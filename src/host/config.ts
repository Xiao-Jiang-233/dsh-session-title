import {
  resolveSessionTitleLlmConfig,
  type SessionTitleLlmConfig,
} from '@deepseek-ai/dsh-session-title-llm'

export interface TitleConfig extends SessionTitleLlmConfig {
  readonly targetWords: number
  readonly targetCjkCharacters: number
}

export const candidateConfig: TitleConfig = Object.freeze({
  maxInputBytes: 8192,
  maxOutputTokens: 4096,
  timeoutMs: 60000,
  targetWords: 5,
  targetCjkCharacters: 10,
})

export function resolveConfig(config: TitleConfig): TitleConfig {
  try {
    if (typeof config !== 'object' || Array.isArray(config)) throw new Error()
    const { targetWords, targetCjkCharacters, ...limits } = { ...config }
    const execution = resolveSessionTitleLlmConfig(limits)
    const snapshot = { ...execution, targetWords, targetCjkCharacters }
    if (
      Object.values(snapshot).every(Number.isSafeInteger) &&
      targetWords > 0 &&
      targetCjkCharacters > 0
    ) {
      return Object.freeze(snapshot)
    }
  } catch {
    // Even a rejected field name can contain private data.
  }
  throw new Error('Invalid title configuration')
}
