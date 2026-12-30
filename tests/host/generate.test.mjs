import assert from 'node:assert/strict'
import { test } from 'node:test'
import { candidateConfig } from '../../src/host/config.ts'
import { bindTitleExecutor } from '../../src/host/generate.ts'
import { chunks, fakeModel, request, route, titleSnapshot } from './fixtures/fake-model.mjs'
import { initial, revision } from './fixtures/official-prompts.mjs'

test('T01/T09: one real native log and one adapter call with the same exact material', async (t) => {
  const { ctx, received, prepared, finished } = fakeModel(t)
  const events = []
  const execute = bindTitleExecutor(ctx, candidateConfig)
  const result = await execute(request(events))
  assert.deepEqual(result.messageSeqs, [0])
  assert.deepEqual(result.model, route)
  assert.equal(prepared.length, 1)
  assert.equal(received.length, 1)
  assert.deepEqual(finished, ['stop'])
  assert.deepEqual(
    events.map((e) => e.type),
    ['session/title-llm-request'],
  )
  const logged = events[0].data
  const call = received[0]
  assert.equal(logged.titleProvider, '@littlesirius/dsh-session-title')
  assert.deepEqual(logged.route, route)
  assert.deepEqual(logged.messageSeqs, result.messageSeqs)
  assert.equal(logged.system, initial)
  assert.equal(call.system, initial)
  assert.deepEqual(logged.messages, call.messages)
  assert.equal(call.messages.length, 1)
  assert.equal(call.messages[0].role, 'user')
  assert.equal(call.purpose, 'session-title')
  assert.equal(call.sessionId, 'synthetic')
  assert.equal(call.reasoningEffort, 'low')
  assert.equal(call.signal, prepared[0].signal)
  assert.equal(ctx.get('sessionTitle'), undefined)
})

test('T11: configured and logged cap may differ from the real adapter cap', async (t) => {
  for (const [maxOutputTokens, window, actual] of [
    [64, 65536, 64],
    [512, 65536, 512],
    [4096, 65536, 4096],
    [4096, 1024, 1024],
    [64, 1024, 64],
  ]) {
    const { ctx, received } = fakeModel(t, { contextWindow: window })
    const events = []
    const execute = bindTitleExecutor(ctx, { ...candidateConfig, maxOutputTokens })
    await execute(request(events))
    assert.equal(events[0].data.maxTokens, maxOutputTokens)
    assert.equal(received[0].maxTokens, actual)
  }
})

test('T05: trimmed revision uses only actual seqs and the provider anchor', async (t) => {
  const { ctx, received } = fakeModel(t)
  const events = []
  const execute = bindTitleExecutor(ctx, { ...candidateConfig, maxInputBytes: 256 })
  const messages = [
    { seq: 0, text: 'z'.repeat(900) },
    { seq: 5, text: '换 Redis' },
    { seq: 20, text: '继续' },
  ]
  const currentTitle = titleSnapshot('SSH')
  const result = await execute(request(events, { messages, currentTitle }))
  assert.equal(received[0].system, revision)
  assert.deepEqual(result.messageSeqs, [5, 20])
  assert.deepEqual(events[0].data.messageSeqs, [5, 20])
  const input = received[0].messages[0].content[0].text
  assert.deepEqual(JSON.parse(input.split('\n')[1]), {
    currentTitle: 'SSH',
    messages: messages.slice(1),
  })
  assert.equal(received.length, 1)
})

test('T01: after a failed first generation, multiple messages still use the initial template', async (t) => {
  const { ctx, received } = fakeModel(t, {
    respond: () => (received.length === 1 ? chunks('', 'max-tokens') : chunks('Fix SSH')),
  })
  const generate = bindTitleExecutor(ctx, candidateConfig)
  const events = []
  const currentTitle = titleSnapshot('Temporary', 'fallback')
  const first = request(events, { currentTitle })
  await assert.rejects(generate(first))
  const messages = [...first.messages, { seq: 8, text: '继续' }]
  const result = await generate(request(events, { currentTitle, messages }))
  assert.deepEqual(result.messageSeqs, [0, 8])
  assert.deepEqual(
    received.map((call) => call.system),
    [initial, initial],
  )
  assert.deepEqual(JSON.parse(received[1].messages[0].content[0].text.split('\n')[1]), messages)
})
