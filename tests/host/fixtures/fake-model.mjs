import { Context } from '@deepseek-ai/cordis'
import { LlmAdapter, LlmRuntime } from '@deepseek-ai/dsh-llm'

export const route = { provider: 'offline', model: 'fixture' }

export function titleSnapshot(title, kind = 'provider', seq = 0) {
  return Object.freeze({
    title,
    source: kind === 'provider' ? { kind, provider: 'other' } : { kind },
    messageSeqs: kind === 'user' ? [] : [seq],
    eventSeq: seq + 1,
    updatedAt: 1,
  })
}

export function request(events, overrides = {}) {
  return {
    session: { id: 'synthetic', append: (type, data) => events.push({ type, data }) },
    messages: [{ seq: 0, text: 'Inspect SSH' }],
    signal: new AbortController().signal,
    route,
    ...overrides,
  }
}

export function chunks(text = 'SSH diagnostics', kind = 'stop') {
  return [
    { type: 'text-delta', index: 0, text },
    { type: 'finish', reason: { kind } },
  ]
}

// No DSH loader, real session, network, credentials or title service. Only the adapter is synthetic.
export function fakeModel(t, { contextWindow, respond = () => chunks() } = {}) {
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  const prepared = []
  const received = []
  const finished = []
  class Adapter extends LlmAdapter {
    async resolveModel(provider, model, signal) {
      prepared.push({ provider, model, signal })
      return {
        provider,
        id: model,
        name: model,
        ...(contextWindow ? { context: { contextWindow } } : {}),
        reasoning: {
          efforts: [
            { id: 'low', name: 'Low' },
            { id: 'high', name: 'High' },
          ],
        },
      }
    }
    async *stream(options) {
      received.push(options)
      for await (const chunk of await respond(options)) {
        if (chunk.type === 'finish') finished.push(chunk.reason.kind)
        yield chunk
      }
    }
  }
  const runtime = new LlmRuntime(ctx)
  runtime.registerAdapter([route.provider], new Adapter())
  return { ctx, prepared, received, finished }
}
