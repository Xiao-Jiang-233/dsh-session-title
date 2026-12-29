import { Buffer } from 'node:buffer'
import type { SessionTitleUserMessage as Message } from '@deepseek-ai/dsh-session-title'

const invalid = () => new Error('No valid title material within budget')

function frame(messages: readonly Message[], currentTitle?: string): string {
  if (currentTitle !== undefined) {
    return `Update the session title from this JSON object:\n${JSON.stringify({ currentTitle, messages })}`
  }
  return `Generate the session title from this JSON array of human messages:\n${JSON.stringify(messages)}`
}

const confirmation =
  /^(?:(?:(?:请?继续|好的?|谢谢|收到|明白了)+|ok(?:ay)?|thanks?|thank you|continue)(?:[\s,.!;，。！；…]+|$))+$/iu
const marker = '\n[...]\n'

function clip({ seq, text }: Message, budget: number): Message {
  text = text.trim()
  if (Buffer.byteLength(JSON.stringify({ seq, text })) <= budget) return { seq, text }
  let room = budget - Buffer.byteLength(JSON.stringify({ seq, text: marker }))
  let start = 0
  let end = text.length
  let headBytes = 0
  let tailBytes = 0
  // Grow the cheaper end first. Price each complete code point after JSON escaping.
  while (room > 0 && start < end) {
    const front = headBytes <= tailBytes
    const next = start + ((text.codePointAt(start) ?? 0) > 0xffff ? 2 : 1)
    const prev = end - (/^[\uDC00-\uDFFF]$/.test(text.charAt(end - 1)) ? 2 : 1)
    const char = front ? text.slice(start, next) : text.slice(prev, end)
    const cost = Buffer.byteLength(JSON.stringify(char)) - 2
    if (cost > room) break
    room -= cost
    if (front) {
      start = next
      headBytes += cost
    } else {
      end = prev
      tailBytes += cost
    }
  }
  if (!headBytes || !tailBytes) throw invalid()
  return { seq, text: text.slice(0, start) + marker + text.slice(end) }
}

function select(rows: Message[], costs: number[], budget: number): Message[] {
  const tasks: number[] = []
  const confirmations: number[] = []
  rows.forEach(({ text }, i) => {
    const group = confirmation.test(text.trim()) ? confirmations : tasks
    group.push(i)
  })
  const latest = tasks.pop() ?? confirmations.pop()
  if (latest === undefined) throw invalid()
  const required = rows[latest]
  const cost = costs[latest]
  if (!required || cost === undefined) throw invalid()
  if (cost > budget) return [clip(required, budget)]
  const keep = new Set([latest])
  let room = budget - cost
  // Give the earliest task one chance after two adjacent substantive turns.
  const recent = tasks.splice(-2).reverse()
  const background = tasks.splice(0, 1)
  for (const group of [recent, background, tasks.reverse(), confirmations.reverse()]) {
    for (const i of group) {
      const size = costs[i]
      if (size !== undefined && size + 1 <= room) {
        keep.add(i)
        room -= size + 1 // comma between array members
      }
    }
  }
  return rows.filter((_, i) => keep.has(i))
}

export function prepareInput(
  messages: readonly Message[],
  maxInputBytes: number,
  currentTitle?: string,
) {
  if (!Number.isSafeInteger(maxInputBytes) || maxInputBytes <= 0 || !messages.length)
    throw invalid()
  let previous = -1
  const rows = Array.from(messages, (message) => {
    if (!message) throw invalid()
    const { seq, text } = message
    if (
      !Number.isSafeInteger(seq) ||
      seq <= previous ||
      typeof text !== 'string' ||
      !text.trim() ||
      /\p{Surrogate}/u.test(text)
    ) {
      throw invalid()
    }
    previous = seq
    return { seq, text }
  })
  // Price each row once, without building a second full transcript on overflow.
  const budget = maxInputBytes - Buffer.byteLength(frame([], currentTitle))
  const costs = rows.map((row) => Buffer.byteLength(JSON.stringify(row)))
  const total = costs.reduce((bytes, cost) => bytes + cost + 1, -1)
  const kept = total <= budget ? rows : select(rows, costs, budget)
  const input = frame(kept, currentTitle)
  if (Buffer.byteLength(input) > maxInputBytes) throw invalid()
  return { input, messageSeqs: kept.map((m) => m.seq) }
}
