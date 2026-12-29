import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { test } from 'node:test'
import { prepareInput } from '../../src/host/input.ts'

const first = 'Generate the session title from this JSON array of human messages:\n'
const update = 'Update the session title from this JSON object:\n'
const anchor = '改进会话标题管理'

function frame(messages, title) {
  return title === undefined
    ? first + JSON.stringify(messages)
    : update + JSON.stringify({ currentTitle: title, messages })
}

function check(messages, limit, title) {
  const result = prepareInput(messages, limit, title)
  assert.ok(Buffer.byteLength(result.input) <= limit)
  const body = JSON.parse(result.input.slice(result.input.indexOf('\n') + 1))
  const rows = title === undefined ? body : body.messages
  assert.equal(result.input, frame(rows, title))
  assert.ok(rows.length > 0)
  assert.deepEqual(
    result.messageSeqs,
    rows.map((m) => m.seq),
  )
  let index = -1
  for (const row of rows) {
    const next = messages.findIndex((m) => m.seq === row.seq)
    assert.ok(next > index)
    index = next
    assert.ok(row.text.isWellFormed())
    if (row.text !== messages[index].text) {
      const parts = row.text.split('\n[...]\n')
      assert.equal(parts.length, 2)
      assert.ok(parts[0] && messages[index].text.startsWith(parts[0]))
      assert.ok(parts[1] && messages[index].text.endsWith(parts[1]))
    }
  }
  return rows
}

for (const limit of [1024, 4096, 8192]) {
  for (const title of [undefined, '原题"\\\n🚀']) {
    test(`T06: ${title ? 'revision' : 'initial'} framing at ${limit} bytes, +/-1`, () => {
      const text = '需\n"\\中😀\t\u0001Mixed'
      const base = [
        { seq: 0, text },
        { seq: 803, text },
      ]
      const room = limit - Buffer.byteLength(frame(base, title))
      for (const delta of [-1, 0, 1]) {
        const rows = [base[0], { seq: 803, text: text + 'a'.repeat(room + delta) }]
        assert.equal(Buffer.byteLength(frame(rows, title)), limit + delta)
        const kept = check(rows, limit, title)
        assert.deepEqual(kept, delta > 0 ? [rows[1]] : rows)
      }
    })
  }
}

test('T10: reproduce the M1 costs and keep the latest full task on overflow', () => {
  for (const [count, size] of [
    [12, 3957],
    [13, 4279],
    [25, 8143],
    [26, 8465],
    [50, 16193],
  ]) {
    const rows = Array.from({ length: count }, (_, i) => ({
      seq: 1 + i * 10,
      text: '测'.repeat(100),
    }))
    assert.equal(Buffer.byteLength(frame(rows, anchor)), size)
    for (const limit of [4096, 8192]) {
      const selected = check(rows, limit, anchor)
      assert.equal(selected.length, Math.min(count, limit === 4096 ? 12 : 25))
      assert.deepEqual(
        selected,
        size <= limit ? rows : [rows[0], ...rows.slice(1 - selected.length)],
      )
    }
  }
})

test('T05: the newest substantive request beats a run of acknowledgements', () => {
  for (const text of [
    '换 Redis',
    '继续排查 SSH 断线',
    '好的，改用 PostgreSQL',
    '不对',
    'OK to deploy?',
  ]) {
    const rows = ['older task', text, '继续', ' 好的！', '谢谢。', 'OK', 'thanks'].map((s, i) => ({
      seq: i,
      text: s,
    }))
    const limit = Buffer.byteLength(frame([rows[1]]))
    assert.deepEqual(check(rows, limit), [rows[1]])
  }
})

test('prefer recent context, retain early background in remaining space, then confirmations', () => {
  const rows = ['项目', 'x'.repeat(400), '近期线索', '换 Redis', '继续', '好的'].map((text, i) => ({
    seq: i * 3,
    text,
  }))
  for (const order of [
    [2, 3],
    [0, 2, 3],
    [0, 2, 3, 5],
  ]) {
    const expected = order.map((i) => rows[i])
    const limit = Buffer.byteLength(frame(expected))
    assert.deepEqual(check(rows, limit), expected)
  }
})

test('all acknowledgements keep real sources, preferring the latest', () => {
  const rows = ['好的', '谢谢', '继续'].map((text, seq) => ({ seq, text }))
  assert.deepEqual(check(rows, Buffer.byteLength(frame([rows[2]]))), [rows[2]])
  assert.deepEqual(check(rows, 1024), rows)
})

test('T07: keep both ends, including a task after a large escaped paste, without mutating input', () => {
  const text = `🧭context\n${'测😀"\\\n'.repeat(10000)}换 Redis 🚀`
  const rows = Object.freeze([Object.freeze({ seq: 0, text }), { seq: 20, text: '继续' }])
  const [row] = check(rows, 1024, anchor)
  assert.equal(row.seq, 0)
  assert.ok(row.text.startsWith('🧭context'))
  assert.ok(row.text.endsWith('换 Redis 🚀'))
  assert.deepEqual(prepareInput(rows, 1024, anchor), prepareInput(rows, 1024, anchor))
})

test('T07: a minimum useful fragment needs two complete code points and the marker', () => {
  const rows = [{ seq: 7, text: `😀${'a'.repeat(80)}尾` }]
  const minimal = [{ seq: 7, text: '😀\n[...]\n尾' }]
  const limit = Buffer.byteLength(frame(minimal, anchor))
  assert.deepEqual(check(rows, limit, anchor), minimal)
  assert.throws(() => prepareInput(rows, limit - 1, anchor))
  assert.throws(() => prepareInput(rows, 1))
})

test('reject empty, malformed, unordered and ambiguous material', () => {
  for (const seqs of [[], [1, 1], [1, 0], [-1], [0.1], [2 ** 53], ['1'], [NaN]]) {
    assert.throws(() =>
      prepareInput(
        seqs.map((seq) => ({ seq, text: 'example' })),
        1024,
      ),
    )
  }
  for (const text of ['', '   ', '\n', '\ud800', null]) {
    assert.throws(() => prepareInput([{ seq: 3, text }], 1024))
  }
  for (const limit of [0, -1, 1.5, NaN, Infinity, '1024']) {
    assert.throws(() => prepareInput([{ seq: 3, text: 'test' }], limit))
  }
})

test('T16: only seq and text enter the JSON, never unrelated snapshot properties', () => {
  const message = {
    seq: 0,
    text: 'explain SSH',
    hidden: 'not material',
    toJSON: () => 'not material',
  }
  assert.equal(prepareInput([message], 1024).input, frame([{ seq: 0, text: message.text }]))
})

test('large history is deterministic and a final acknowledgement cannot displace the last task', () => {
  const rows = Array.from({ length: 20000 }, (_, seq) => ({ seq, text: '继续' }))
  rows[12345].text = '换 Redis'
  const result = check(rows, 1024)
  assert.deepEqual(result[0], rows[12345])
  assert.deepEqual(result, check(rows, 1024))
})

test('C5: two adjacent tasks then original context beat middle history and trailing confirmations', () => {
  const rows = [
    '项目背景',
    '准备框架',
    '配置存储',
    '开启登录',
    '排查掉线',
    '调整保活',
    '继续',
    '更换缓存',
    '好的',
    '继续',
  ].map((text, seq) => ({ seq, text }))
  const expected = [rows[0], rows[4], rows[5], rows[7]]
  assert.deepEqual(check(rows, Buffer.byteLength(frame(expected))), expected)
})

test('T16: sparse snapshots and non-string values cannot forge material', () => {
  const rows = Array(2)
  rows[1] = { seq: 1, text: 'SSH' }
  assert.throws(() => prepareInput(rows, 1024))
  const text = { trim: () => 'safe', toJSON: () => 'not a user message' }
  assert.throws(() => prepareInput([{ seq: 0, text }], 1024))
})

test('T05: a whole chain of acknowledgement phrases must not displace a long requirement', () => {
  const task = { seq: 1, text: `${'x'.repeat(1200)}换 Redis` }
  for (const text of [
    '好的，继续。',
    '好！谢谢，继续',
    'OK, thanks!',
    '继续\n继续',
    '谢谢；好的',
    '好，继续，谢谢',
  ]) {
    const kept = check([task, { seq: 11, text }], 1024)
    assert.equal(kept[0].seq, 1)
    assert.ok(kept[0].text.endsWith('换 Redis'))
  }
  for (const text of [
    '好的，继续排查 SSH 断线',
    '请继续排查 SSH 断线',
    '好的继续，改用 PostgreSQL',
    '谢谢，换 Redis',
    'OK, continue with unit tests',
    '好？',
  ]) {
    assert.deepEqual(check([task, { seq: 11, text }], 1024), [{ seq: 11, text }])
  }
})

for (const text of ['请继续', '好的继续', '好的，请继续。']) {
  test(`T05: keep the latest long task before “${text}” only when selection is needed`, () => {
    const task = { seq: 1, text: `${'x'.repeat(1200)}换 Redis` }
    const rows = [task, { seq: 11, text }]
    assert.deepEqual(check(rows, 4096, anchor), rows)
    const selected = check(rows, 1024, anchor)
    assert.deepEqual(
      selected.map((row) => row.seq),
      [task.seq],
    )
    assert.ok(selected[0].text.endsWith('换 Redis'))
  })
}
