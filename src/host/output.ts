import { Buffer } from 'node:buffer'
import { extractTextContent } from '@deepseek-ai/dsh-llm/message'
import { normalizeSessionTitle, type SessionTitleUserMessage } from '@deepseek-ai/dsh-session-title'
import type { SessionTitleLlmResponse } from '@deepseek-ai/dsh-session-title-llm'

const invalid = () => new Error('Invalid title output')

function nonTitle(text: string): boolean {
  const structure = /```|~~~|^[`"'“‘{[<]|^#{1,6} |^[-*+] |^\*|^\d+[.)] |<\/?(?:think|title)>/iu
  const scalar = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)$/iu
  const english =
    /^(?:(?:(?:suggested |proposed )?title|explanation|reason) *:|here(?:'s| is) |this is (?:the |a )?title\b|this (?:session|conversation) (?:is|covers|discusses) )/iu
  const chinese =
    /^(?:(?:标题|建议标题|解释|说明) *:|(?:以下|下面)是|这是一个关于|(?:我建议的|本次对话的)?标题是|(?:本次|这次|本)(?:对话|会话|讨论)(?:的|是|主要|涉及|围绕))/u
  return structure.test(text) || scalar.test(text) || english.test(text) || chinese.test(text)
}

// Share field recognition for direct output and bare values echoed from the request.
const assignment =
  /(?:authorization|cookie|password|passwd|secret|api[ _-]?key|token|密码|密钥|令牌)["']?\s*[:：=]\s*(?:(?:bearer|basic)\s+)?["']?([^\s"'`,;，；。！？]*)/giu
const auth =
  /\b(?:bearer +(?!tokens?\b)|basic +(?=[a-z0-9+/]{8,})(?=[a-z0-9+/]*[0-9+/=]))([\w.+/=-]{6,})/giu

function sensitive(title: string, messages: readonly SessionTitleUserMessage[]): boolean {
  const token =
    /\b(?:sk- *[\w-]{8,}|gh[pousr]_\w+|github_pat_\w+|eyJ[\w-]+\.[\w-]+\.[\w-]+)|-----BEGIN .*PRIVATE KEY/iu
  const marker =
    /(?:secret|sensitive|canary|private)[_-](?:key|token|marker|canary|value)|(?:test|synthetic)[_-](?:secret|sensitive|token|private)/iu
  const personal = /\S+@[^\s@]+\.\w+|:\/\/[^/ ]+@|(?:\b[a-z]:[\\/]|\/(?:users|home|root)\/)/iu
  if (token.test(title) || marker.test(title) || personal.test(title)) return true
  if (title.search(assignment) !== -1 || title.search(auth) !== -1) return true

  // Delimiters next to a pasted credential need not be echoed by the model.
  const folded = title.toLowerCase()
  const words = folded.split(/[^\p{L}\p{N}]+/u)
  function contains(value: string): boolean {
    // Short values only match whole words, not arbitrary substrings of technical names.
    if (value.length >= 4) return folded.includes(value)
    return value.length > 0 && (folded === value || words.includes(value))
  }
  function echoed(raw: string): boolean {
    const value = raw.normalize('NFKC').toLowerCase()
    if (contains(value)) return true
    let end = value.length
    while (end && /[.!?)\]}>、]/u.test(value.charAt(end - 1))) end--
    return end < value.length && contains(value.slice(0, end))
  }
  for (const { text } of messages) {
    for (const pattern of [assignment, auth]) {
      for (const [, value] of text.matchAll(pattern)) {
        if (value && echoed(value)) return true
      }
    }
    for (const [header] of text.matchAll(/\bcookie *[:：][^\r\n]+/giu)) {
      for (const [, value] of header.matchAll(/= *["']?([^\s;"',，；。！？]+)/gu)) {
        if (value && echoed(value)) return true
      }
    }
  }
  return false
}

export function parseTitle(
  { finish, blocks }: SessionTitleLlmResponse,
  messages: readonly SessionTitleUserMessage[],
): string {
  if (
    finish.kind !== 'stop' ||
    blocks.some(
      (block) =>
        (block.type !== 'reasoning' && block.type !== 'text') || typeof block.text !== 'string',
    )
  )
    throw invalid()
  const text = extractTextContent(blocks, { separator: ' ' }).trim()
  // Reject a second line before the host collapses whitespace, and reject rather than truncate.
  if (/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text.replaceAll('\t', ' '))) throw invalid()
  const line = normalizeSessionTitle(text, Number.MAX_SAFE_INTEGER)
  const title = line.replace(/^(\*{1,3})([^*]+)\1$/u, '$2').trim()
  if (!/[\p{L}\p{N}]/u.test(title) || Buffer.byteLength(title) > 80) throw invalid()
  const comparable = title.normalize('NFKC')
  if (nonTitle(comparable) || sensitive(comparable, messages)) throw invalid()
  return title
}
