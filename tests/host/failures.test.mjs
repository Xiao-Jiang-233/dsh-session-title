import assert from 'node:assert/strict'
import { test } from 'node:test'
import { candidateConfig } from '../../src/host/config.ts'
import { bindTitleExecutor } from '../../src/host/generate.ts'
import { chunks, fakeModel, request, route, titleSnapshot } from './fixtures/fake-model.mjs'

test('T07: invalid sources or an impossible budget fail before resolution, logging or dispatch', async (t) => {
  const { ctx, prepared, received } = fakeModel(t)
  const events = []
  const generate = bindTitleExecutor(ctx, { ...candidateConfig, maxInputBytes: 1 })
  await assert.rejects(generate(request(events)))
  const ordinary = bindTitleExecutor(ctx, candidateConfig)
  const row = { seq: 1, text: 'SSH' }
  for (const messages of [[], [row, row], [{ seq: 0, text: ' ' }]]) {
    await assert.rejects(ordinary(request(events, { messages })))
  }
  assert.deepEqual([prepared.length, events.length, received.length], [0, 0, 0])
})

test('T08: missing route, failure after logging, and adapter failure are distinct; no retries', async (t) => {
  let failBeforeSend = true
  const { ctx, prepared, received, finished } = fakeModel(t, {
    respond: () => {
      if (received.length === 1) throw new Error('synthetic upstream error')
      return chunks()
    },
  })
  ctx.on('llm/stream', (_options, next) => {
    if (failBeforeSend) {
      failBeforeSend = false
      throw new Error('synthetic pre-send failure')
    }
    return next()
  })
  const events = []
  const generate = bindTitleExecutor(ctx, candidateConfig)
  const counts = () => [prepared.length, events.length, received.length, finished.length]
  const failed = { message: 'Title execution failed' }
  await assert.rejects(generate(request(events, { route: undefined })), failed)
  assert.deepEqual(counts(), [0, 0, 0, 0])
  await assert.rejects(generate(request(events)), failed)
  assert.deepEqual(counts(), [1, 1, 0, 0])
  await assert.rejects(generate(request(events)), failed)
  assert.deepEqual(counts(), [2, 2, 1, 0])
  assert.equal((await generate(request(events))).title, 'SSH diagnostics')
  assert.deepEqual(counts(), [3, 3, 2, 1])
  assert.deepEqual(
    events.map((e) => e.type),
    Array(3).fill('session/title-llm-request'),
  )
})

test('T08/T11: reasoning exhaustion, forced truncation and rejected model routes at every cap', async (t) => {
  for (const maxOutputTokens of [64, 512, 4096]) {
    const thought = { type: 'reasoning-delta', index: 1, text: 'private' }
    const tool = {
      type: 'block-end',
      index: 2,
      block: { type: 'tool-call', id: 'synthetic', name: 'never', arguments: '{}' },
    }
    const replies = [
      [thought, ...chunks('half', 'max-tokens')],
      [thought, { type: 'finish', reason: { kind: 'stop' } }],
      chunks('not a title', 'tool-calls'),
      [tool, ...chunks()],
      chunks('   '),
      [thought, ...chunks('Debug Redis')],
    ]
    const { ctx, received, finished } = fakeModel(t, { respond: () => replies.shift() })
    const generate = bindTitleExecutor(ctx, { ...candidateConfig, maxOutputTokens })
    const events = []
    const currentTitle = titleSnapshot('Original')
    await assert.rejects(
      generate(request(events, { route: { ...route, provider: 'unavailable' } })),
    )
    assert.equal(events.length, 0)
    for (let i = 0; i < 5; i++) {
      await assert.rejects(generate(request(events, { currentTitle })), {
        message: 'Invalid title output',
      })
      assert.equal(received.length, i + 1)
    }
    assert.equal((await generate(request(events, { currentTitle }))).title, 'Debug Redis')
    assert.deepEqual(
      received.map((o) => o.maxTokens),
      Array(6).fill(maxOutputTokens),
    )
    assert.deepEqual(finished, ['max-tokens', 'stop', 'tool-calls', 'stop', 'stop', 'stop'])
    assert.deepEqual(
      events.map((e) => e.type),
      Array(6).fill('session/title-llm-request'),
    )
  }
})

test('T11: a fitted cap does not make a partial title acceptable or cause a second request', async (t) => {
  const { ctx, received } = fakeModel(t, {
    contextWindow: 1024,
    respond: () => chunks('Partial', 'max-tokens'),
  })
  const events = []
  const generate = bindTitleExecutor(ctx, candidateConfig)
  await assert.rejects(generate(request(events)), { message: 'Invalid title output' })
  assert.equal(events[0].data.maxTokens, 4096)
  assert.deepEqual(
    received.map((o) => o.maxTokens),
    [1024],
  )
})

test('0.4.0-rc.1 limitation: silent stream end is indistinguishable from stop, not an adapter error', async (t) => {
  let attempt = 0
  const { ctx, finished } = fakeModel(t, {
    async *respond() {
      yield { type: 'text-delta', index: 0, text: 'SSH diagnostics' }
      if (++attempt === 1) yield { type: 'finish', reason: { kind: 'stop' } }
      if (attempt === 3) throw new Error('synthetic disconnect after partial text')
    },
  })
  const generate = bindTitleExecutor(ctx, candidateConfig)
  const regular = await generate(request([]))
  const silent = await generate(request([]))
  assert.deepEqual(silent, regular)
  await assert.rejects(generate(request([])), { message: 'Title execution failed' })
  assert.deepEqual(finished, ['stop'])
})
