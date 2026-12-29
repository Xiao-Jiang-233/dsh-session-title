import type { SessionTitleProviderRequest } from '@deepseek-ai/dsh-session-title'
import type { TitleConfig } from './config.ts'
import { prepareInput } from './input.ts'

// Unexported system prompt, @deepseek-ai/dsh-session-title-all-prompts-llm 0.4.0-rc.1.
// Copyright (c) 2026 DeepSeek, MIT (see LICENSE).
function systemPrompt(config: TitleConfig, hasCurrentTitle: boolean): string {
  return [
    'Create a concise title for an AI coding-assistant session from the supplied human messages.',
    'Return only the title on one line, **in plain text of natural language**, with no quotes, prefix, explanation, Markdown, XML, or terminal control codes. No code is allowed.',
    'Use the language of the messages.',
    `Aim for about ${config.targetWords} words in non-CJK languages or ${config.targetCjkCharacters} CJK characters.`,
    'If the messages give little to name, still return a short best-effort title, such as Greeting, instead of explaining.',
    ...(hasCurrentTitle
      ? [
          'An existing title is supplied as currentTitle. If it still accurately describes the main topic or task, return it exactly unchanged.',
          'Follow-up questions, additional details within the same topic, acknowledgements such as "thanks", and requests to continue do not by themselves justify a title change.',
          'Do not reword, polish, shorten, or replace synonyms in an adequate title. Keeping its exact wording takes priority over the target length.',
          'Change the title only when the messages materially change or expand the main topic or task so that the existing title is no longer accurate.',
        ]
      : []),
  ].join('\n')
}

export function prepareTitle(
  request: Pick<SessionTitleProviderRequest, 'messages' | 'currentTitle'>,
  config: TitleConfig,
) {
  const title =
    request.currentTitle?.source.kind === 'provider' ? request.currentTitle.title : undefined
  return {
    system: systemPrompt(config, title !== undefined),
    ...prepareInput(request.messages, config.maxInputBytes, title),
  }
}
