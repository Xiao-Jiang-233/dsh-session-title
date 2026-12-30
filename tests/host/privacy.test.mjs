import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fallbackSessionTitle } from '@deepseek-ai/dsh-session-title'
import { candidateConfig } from '../../src/host/config.ts'
import { bindTitleExecutor } from '../../src/host/generate.ts'
import { chunks, fakeModel, request, route, titleSnapshot } from './fixtures/fake-model.mjs'

test('same title is a real result with current sources, not a shortcut or raw response', async (t) => {
  const currentTitle = titleSnapshot('排查 SSH 断线')
  const { ctx, received } = fakeModel(t, {
    respond: () => [
      { type: 'reasoning-delta', index: 1, text: 'not visible' },
      ...chunks(currentTitle.title),
    ],
  })
  const generate = bindTitleExecutor(ctx, candidateConfig)
  const events = []
  const messages = [
    { seq: 0, text: 'SSH 断线' },
    { seq: 21, text: '继续' },
  ]
  const result = await generate(request(events, { messages, currentTitle }))
  assert.deepEqual(result, { title: currentTitle.title, messageSeqs: [0, 21], model: route })
  assert.equal(received.length, 1)
  assert.deepEqual(
    events.map((e) => e.type),
    ['session/title-llm-request'],
  )
})

test('T16: native fallback and request may expose the marker; title, errors and new logs must not', async (t) => {
  const marker = 'M2_SECRET_CANARY'
  const body = `${marker} inspect SSH`
  const fallback = fallbackSessionTitle(body, 5, 40)
  assert.ok(fallback.includes(marker))
  const currentTitle = titleSnapshot(fallback, 'fallback')
  const logs = []
  for (const key of ['log', 'warn', 'error', 'info', 'debug'])
    t.mock.method(console, key, () => logs.push(key))
  let attempt = 0
  const { ctx, received } = fakeModel(t, {
    respond() {
      if (++attempt === 1) return chunks(marker)
      if (attempt === 2) throw new Error(`Authorization: Bearer ${marker}; /home/fixture/private`)
      return chunks('Inspect SSH')
    },
  })
  ctx.logger.exporter({ export: () => logs.push('cordis') })
  const generate = bindTitleExecutor(ctx, candidateConfig)
  const events = []
  const req = request(events, { currentTitle, messages: [{ seq: 0, text: body }] })
  for (const expected of ['Invalid title output', 'Title execution failed']) {
    await assert.rejects(generate(req), (error) => {
      assert.equal(String(error), `Error: ${expected}`)
      assert.equal(error.cause, undefined)
      assert.ok(!JSON.stringify(error).includes(marker))
      return true
    })
  }
  assert.equal((await generate(req)).title, 'Inspect SSH')
  assert.equal(received.length, 3)
  assert.deepEqual(
    events.map((e) => e.type),
    Array(3).fill('session/title-llm-request'),
  )
  assert.ok(events[0].data.messages[0].content[0].text.includes(marker))
  assert.deepEqual(logs, [])
})

test('T16: reject a bare value echoed from an explicit credential assignment', async (t) => {
  const { ctx } = fakeModel(t, { respond: () => chunks('Check sampleValue889') })
  const generate = bindTitleExecutor(ctx, candidateConfig)
  for (const text of [
    'token=sampleValue889',
    'API_KEY: "sampleValue889"',
    'Authorization: Bearer sampleValue889',
    '密码：sampleValue889',
    'token=sampleValue889。',
    'token=sampleValue889.',
    'Cookie: sid=sampleValue889',
    'Cookie: theme=light; uid=sampleValue889; Secure',
    'API_KEY=sampleValue889，后面是正常内容',
    'Authorization: Basic sampleValue889',
    '请测试请求（token=sampleValue889）',
    'token=SampleValue889',
  ]) {
    const req = request([], { messages: [{ seq: 0, text }] })
    await assert.rejects(generate(req), { message: 'Invalid title output' })
  }
})

for (const [scenario, text, value] of [
  ['query parameter', 'https://example.invalid/?token=sampleValue889&mode=demo', 'sampleValue889'],
  ['inline code', 'token=`sampleValue889`', 'sampleValue889'],
  ['fullwidth separator', 'API_KEY＝sampleValue889', 'sampleValue889'],
  ['short punctuated value', 'token=a.b', 'a.b'],
  ['query fragment', 'https://example.invalid/?token=sampleValue889#view', 'sampleValue889'],
  ['cookie', 'Cookie: theme=light; id=`sampleValue889`', 'sampleValue889'],
  ['fullwidth punctuation', '密码＝sampleValue889！请检查', 'sampleValue889'],
  ['literal ampersand', 'password="demo&two"', 'demo&two'],
  ['leading punctuation', 'password="#sampleValue889"', '#sampleValue889'],
  ['later query parameter', 'token=other&key=1&secret=sampleValue889', 'sampleValue889'],
  ['after an empty parameter', '?token=&secret=sampleValue889&mode=demo', 'sampleValue889'],
  ['quoted query value', "?token=other&secret='sampleValue889'", 'sampleValue889'],
  ['inline query value', '?token=other&secret=`a.b`', 'a.b'],
  ['quoted query with fragment', '?token=other&secret="Redis#42"', 'Redis#42'],
]) {
  test(`T16: reject a bare credential echo (${scenario})`, async (t) => {
    const { ctx, received } = fakeModel(t, { respond: () => chunks(`Check ${value} now`) })
    const generate = bindTitleExecutor(ctx, candidateConfig)
    const events = []
    const req = request(events, { messages: [{ seq: 0, text }] })
    await assert.rejects(generate(req), { message: 'Invalid title output' })
    assert.equal(received.length, 1)
    assert.equal(received[0].messages[0].content[0].text.includes(JSON.stringify(text)), true)
    assert.deepEqual(
      events.map((event) => event.type),
      ['session/title-llm-request'],
    )
  })
}
