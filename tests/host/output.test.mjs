import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseTitle } from '../../src/host/output.ts'

const visible = (text) => ({ type: 'text', text })
const reasoning = { type: 'reasoning', text: 'Not the title' }
function parse(blocks, kind = 'stop') {
  return parseTitle({ finish: { kind }, blocks }, [])
}

test('T09: preserve natural titles, wording, punctuation and language', () => {
  for (const title of [
    '排查 SSH 断线',
    '修复 C++ 与 C# 互操作',
    'Node.js Redis connection pool',
    'OAuth 2.0 in DSH 0.4.0',
    'SSH 接続の修正',
    'Redis 연결 점검',
    'API key rotation',
    'Token refresh',
    'Fix JSON serialization',
    'Rework __init__',
    'Fix #123: SSH',
    'C#',
    'Greeting',
  ]) {
    assert.equal(parse([visible(title)]), title)
  }
})

test('T09: ignore reasoning and normalize only redundant whitespace and whole-line emphasis', () => {
  assert.equal(parse([reasoning, visible(' \n **排查\t  SSH 断线** \r\n')]), '排查 SSH 断线')
  assert.equal(parse([visible('Fix'), reasoning, visible('Node.js')]), 'Fix Node.js')
  assert.equal(parse([visible('***Redis 调优***')]), 'Redis 调优')
  assert.equal(parse([visible('C++ void* pointers')]), 'C++ void* pointers')
})

test('T08/T11: only accept normal stop with visible text and no tools or other payloads', () => {
  const text = visible('Partial but plausible')
  for (const kind of ['max-tokens', 'tool-calls', 'aborted', 'error', 'unknown'])
    assert.throws(() => parse([text], kind))
  for (const blocks of [
    [],
    [reasoning],
    [text, { type: 'tool-call' }],
    [{ type: 'file' }, text],
    [text, { type: 'unrecognized' }],
    [visible(null)],
    [visible({ title: 'SSH' })],
    [visible(1)],
  ]) {
    assert.throws(() => parse(blocks))
  }
})

test('T08/T09: reject the whole result on invalid structure or obvious commentary', () => {
  for (const text of [
    '',
    ' \r\n ',
    '***',
    '...',
    '"SSH 调试"',
    '```json',
    '~~~js',
    '```Redis```',
    '{"title":"SSH"}',
    '["SSH"]',
    '{invalid}',
    '<title>SSH</title>',
    '<think>secret</think> SSH',
    '# Heading',
    '- first candidate',
    'Title: Debug Redis',
    'Explanation: I chose SSH because it is the main topic.',
    'Suggested title: Fix SSH',
    '***Title:*** Fix Redis',
    'This is the title: SSH',
    '这是一个关于排查 SSH 断线的标题。',
    '我建议的标题是：排查 SSH',
    'null',
    'true',
    '42',
    '标题：排查故障',
    '下面是建议的标题：排查 SSH',
    'Here is a title for this session: SSH',
    'This session is about fixing SSH.',
    '本次对话主要讨论了标题解析。',
    'SSH\nExplanation: details',
    'SSH\rRedis',
    'SSH\u2028Redis',
    'SSH\u2029Redis',
    'SSH\n\nRedis',
  ]) {
    assert.throws(() => parse([visible(text)]), { message: 'Invalid title output' })
  }
})

test('T08: reject explanatory labels following a title across visible blocks', () => {
  for (const blocks of [
    [visible('Fix Redis'), visible('Explanation: I chose this because Redis failed.')],
    [visible('修复 Redis'), reasoning, visible('说明：这是本次对话的主题')],
    [visible('Fix Redis'), visible('Reason'), visible(': the user requested it')],
  ]) {
    assert.throws(() => parse(blocks), { message: 'Invalid title output' })
  }
})

test('T08: reject a title with an explicit inline explanation', () => {
  for (const text of [
    'Fix Redis — Explanation: this was the main task',
    'Fix Redis Reason: connection errors',
    '修复 Redis。解释：用户要求排查连接失败',
  ]) {
    assert.throws(() => parse([visible(text)]), { message: 'Invalid title output' })
  }
})

test('T08: emphasized explanation labels still introduce commentary', () => {
  for (const blocks of [
    [visible('Fix Redis **Explanation:** main task')],
    [visible('Fix Redis'), visible('**Reason:** user asked')],
    [visible('修复 Redis **解释**：主题')],
  ]) {
    assert.throws(() => parse(blocks), { message: 'Invalid title output' })
  }
})

test('T09: preserve ordinary technical fragments and label-like words in titles', () => {
  assert.equal(
    parse([visible('Fix Redis'), visible('connection limits')]),
    'Fix Redis connection limits',
  )
  assert.equal(parse([visible('Fix issue'), visible('42')]), 'Fix issue 42')
  for (const title of [
    'Node.js: explain errors',
    'HTTP reason phrases',
    'AbortSignal.reason: handle cancellation',
    'Fix X-Reason: header',
    'Redis 配置说明：连接池',
  ]) {
    assert.equal(parse([visible(title)]), title)
  }
})

test('T09: enforce 80 UTF-8 bytes after cleanup without cutting an overlong title', () => {
  const exact = `${'测'.repeat(26)}AB`
  assert.equal(parse([visible(` **${exact}** `)]), exact)
  for (const text of [`${exact}C`, '测'.repeat(27), 'x'.repeat(81), `${'🚀'.repeat(20)}x`]) {
    assert.throws(() => parse([visible(text)]))
  }
})

test('T16: reject misleading controls and unpaired surrogates', () => {
  for (const text of [
    'SSH\0Title',
    '\u001b[31mRed',
    '\u009dlink\u0007',
    '\u202eSSH',
    'Re\u200bdis',
    '\ud800',
    'SSH\udfff',
  ]) {
    assert.throws(() => parse([visible(text)]))
  }
})

test('T16: sensitive echoes fail with a fixed diagnostic, including split or emphasized text', () => {
  for (const text of [
    'Authorization: Bearer example',
    'Bearer sampleonly',
    'Authorization: Basic sampleValue889',
    'Basic ZmFrZV9wYWlyOng=',
    'api_key=synthetic',
    'token: sampleonly',
    'Password = synthetic',
    '密码：样本',
    'Cookie: id=example',
    'sk-example-not-a-real-key',
    'ghp_syntheticExampleOnly',
    '-----BEGIN PRIVATE KEY-----',
    'M2_SECRET_CANARY',
    '**SYNTHETIC_SECRET_123**',
    'https://name:password@example.invalid',
    'user@example.invalid',
    'C:\\Users\\fixture\\private',
    '/home/fixture/private',
    'ＡＰＩ＿ＫＥＹ＝EXAMPLE',
  ]) {
    assert.throws(() => parse([visible(text)]), { message: 'Invalid title output' })
  }
  assert.throws(() => parse([visible('Bearer'), visible('example')]))
  assert.throws(() => parse([visible('sk-'), visible('example-not-a-real-key')]))
})

test('T16: ordinary authentication and setup terms are not bare credentials', () => {
  for (const text of [
    'Basic authentication',
    'Basic OAuth2 setup',
    'Bearer tokens in Node.js',
    'Basic Node.js setup',
    'Basic Redis configuration',
    'OAuth 2.0 bearer token refresh',
  ]) {
    const output = { finish: { kind: 'stop' }, blocks: [visible(text)] }
    assert.equal(parseTitle(output, [{ seq: 0, text }]), text)
  }
})

test('T16: delimit bare values in running text, including short exact matches', () => {
  for (const [text, title] of [
    ['token=sampleValue889。请检查', '检查 sampleValue889'],
    ['密码=测验值', '测验值'],
    ['API key=demo.456.)', 'Check demo.456'],
    ['Cookie: sid=demo.456。请处理', 'Check demo.456'],
  ]) {
    const response = { finish: { kind: 'stop' }, blocks: [visible(title)] }
    assert.throws(() => parseTitle(response, [{ seq: 0, text }]), {
      message: 'Invalid title output',
    })
  }
})

test('T16: punctuation may be part of a credential, not just a delimiter', () => {
  for (const [text, title] of [
    ['password="Ab1!"', 'Check Ab1!'],
    ['Cookie: sid=Ab1!', 'Fix Ab1! login'],
    ['token=Ab1.', 'Check Ab1'],
    ['token=abc', 'Rotate abc now'],
  ]) {
    const response = { finish: { kind: 'stop' }, blocks: [visible(title)] }
    assert.throws(() => parseTitle(response, [{ seq: 0, text }]), {
      message: 'Invalid title output',
    })
  }
  const normal = { finish: { kind: 'stop' }, blocks: [visible('Deploy Redis')] }
  assert.equal(parseTitle(normal, [{ seq: 0, text: 'token=is' }]), 'Deploy Redis')
})

test('T16: URL separators inside quoted values do not end the credential', () => {
  const title = 'Fix Redis connection'
  const response = { finish: { kind: 'stop' }, blocks: [visible(title)] }
  for (const text of [
    'password="Redis#2026"',
    'password=`Redis&mode=demo`',
    '?token=other&secret="Redis#42"',
  ]) {
    assert.equal(parseTitle(response, [{ seq: 0, text }]), title)
  }
})

test('T16: match short literal values at word boundaries, not inside technical terms', () => {
  const messages = [{ seq: 0, text: 'token=a.b' }]
  const response = (title) => ({ finish: { kind: 'stop' }, blocks: [visible(title)] })
  for (const title of ['Inspect data.box', 'Check a.backup', 'Keep xa.b', 'Update aXb now']) {
    assert.equal(parseTitle(response(title), messages), title)
  }
  assert.throws(() => parseTitle(response('data.box and a.b'), messages), {
    message: 'Invalid title output',
  })
})
