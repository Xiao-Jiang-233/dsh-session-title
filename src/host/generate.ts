import type { Context } from '@deepseek-ai/cordis'
import {
  SessionTitleProviderId,
  type SessionTitleProviderRequest,
  type SessionTitleProviderResult,
} from '@deepseek-ai/dsh-session-title'
import {
  bindSessionTitleModel,
  executeSessionTitleLlm,
  SESSION_TITLE_TIMEOUT_CODE,
} from '@deepseek-ai/dsh-session-title-llm'
import pkg from '../../package.json' with { type: 'json' }
import { resolveConfig, type TitleConfig } from './config.ts'
import { parseTitle } from './output.ts'
import { prepareTitle } from './prompt.ts'

const providerId = SessionTitleProviderId(pkg.name)

export function bindTitleExecutor(ctx: Context, config: TitleConfig) {
  const policy = resolveConfig(config)
  const slot = bindSessionTitleModel(ctx, 'bundle')
  return async (request: SessionTitleProviderRequest): Promise<SessionTitleProviderResult> => {
    let failure = 'Invalid title input'
    try {
      request.signal.throwIfAborted()
      const prepared = prepareTitle(request, policy)
      failure = 'Title execution failed'
      const response = await executeSessionTitleLlm(ctx, policy, request, providerId, {
        ...prepared,
        slot,
      })
      request.signal.throwIfAborted()
      failure = 'Invalid title output'
      const title = parseTitle(response, request.messages)
      request.signal.throwIfAborted()
      return { title, messageSeqs: prepared.messageSeqs, model: response.model }
    } catch (error) {
      // The host logs String(error). Never forward arbitrary abort reasons, metadata or causes.
      if (request.signal.aborted) throw new Error('Title generation cancelled')
      if (error instanceof Error && 'code' in error && error.code === SESSION_TITLE_TIMEOUT_CODE) {
        throw Object.assign(new Error('Title generation timed out'), {
          code: SESSION_TITLE_TIMEOUT_CODE,
        })
      }
      throw new Error(failure)
    }
  }
}
