import assert from 'node:assert/strict'
import { test } from 'node:test'
import { candidateConfig } from '../../src/host/config.ts'
import { bindTitleExecutor } from '../../src/host/generate.ts'
import { chunks, fakeModel, request, route } from './fixtures/fake-model.mjs'

const cancelled = { message: 'Title generation cancelled' }

test('T08: cancellation wins before preparing material and never discloses the reason', async (t) => {
  const { ctx, prepared, received } = fakeModel(t)
  const generate = bindTitleExecutor(ctx, candidateConfig)
  const events = []
  const signal = AbortSignal.abort(new Error('synthetic secret cancellation reason'))
  await assert.rejects(generate(request(events, { signal, messages: [] })), cancelled)
  await assert.rejects(generate(request(events, { signal })), cancelled)
  assert.deepEqual([prepared.length, events.length, received.length], [0, 0, 0])
})

for (const mode of ['cancel', 'timeout']) {
  test(`T08/R02: ${mode} signals before an uncooperative stream settles; discard its late text`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const start = Promise.withResolvers()
    const release = Promise.withResolvers()
    let ended = false
    let settled = false
    const { ctx, received } = fakeModel(t, {
      async *respond(options) {
        if (received.length === 1) {
          start.resolve(options.signal)
          try {
            await release.promise
            yield* chunks('Late result')
          } finally {
            ended = true
          }
        } else yield* chunks('Recovered')
      },
    })
    const generate = bindTitleExecutor(ctx, candidateConfig)
    const controller = new AbortController()
    const events = []
    const pending = generate(request(events, { signal: controller.signal })).finally(() => {
      settled = true
    })
    const signal = await start.promise
    t.mock.timers.tick(candidateConfig.timeoutMs - 1)
    assert.equal(signal.aborted, false)
    if (mode === 'cancel') controller.abort(new Error('personal details'))
    else t.mock.timers.tick(1)
    assert.equal(signal.aborted, true)
    assert.equal(controller.signal.aborted, mode === 'cancel')
    await new Promise(setImmediate)
    assert.equal(ended, false)
    assert.equal(settled, false)
    release.resolve()
    await assert.rejects(pending, mode === 'cancel' ? cancelled : { code: 'SESSION_TITLE_TIMEOUT' })
    assert.ok(ended && settled)
    assert.equal(received.length, 1)
    assert.equal((await generate(request(events))).title, 'Recovered')
    assert.equal(received.length, 2)
    assert.deepEqual(
      events.map((e) => e.type),
      Array(2).fill('session/title-llm-request'),
    )
  })
}

test('R02: a cancellation while interpreting the assembled response still prevents acceptance', async (t) => {
  const controller = new AbortController()
  const block = {
    type: 'text',
    get text() {
      controller.abort()
      return 'Stale'
    },
  }
  const { ctx } = fakeModel(t, {
    respond: () => [
      { type: 'block-end', index: 0, block },
      { type: 'finish', reason: { kind: 'stop' } },
    ],
  })
  const generate = bindTitleExecutor(ctx, candidateConfig)
  await assert.rejects(generate(request([], { signal: controller.signal })), cancelled)
})

test('T05/T13: two routes finish out of order without sharing material, cancellation or results', async (t) => {
  const start = Promise.withResolvers()
  const release = Promise.withResolvers()
  const { ctx, received } = fakeModel(t, {
    respond(options) {
      if (options.sessionId === 'A') {
        start.resolve()
        return release.promise
      }
      return chunks('Redis setup')
    },
  })
  const generate = bindTitleExecutor(ctx, candidateConfig)
  const a = new AbortController()
  const eventsA = []
  const eventsB = []
  const reqA = request(eventsA, { signal: a.signal, messages: [{ seq: 3, text: 'SSH issue' }] })
  reqA.session.id = 'A'
  const first = generate(reqA)
  await start.promise
  const routeB = { ...route, model: 'second' }
  const reqB = request(eventsB, { route: routeB, messages: [{ seq: 9, text: 'Redis setup' }] })
  reqB.session.id = 'B'
  const second = await generate(reqB)
  assert.deepEqual(second, { title: 'Redis setup', messageSeqs: [9], model: routeB })
  a.abort()
  release.resolve(chunks('Old SSH title'))
  await assert.rejects(first, cancelled)
  assert.deepEqual(
    received.map((o) => o.sessionId),
    ['A', 'B'],
  )
  assert.equal(received[1].signal.aborted, false)
  assert.ok(!received[0].messages[0].content[0].text.includes('Redis'))
  assert.ok(!received[1].messages[0].content[0].text.includes('SSH'))
  assert.deepEqual(eventsA[0].data.messageSeqs, [3])
  assert.deepEqual(eventsB[0].data.messageSeqs, [9])
})
