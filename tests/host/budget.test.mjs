import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { test } from 'node:test'
import {
  bindSessionTitleModel,
  executeSessionTitleLlm,
  resolveSessionTitleLlmConfig,
} from '@deepseek-ai/dsh-session-title-llm'
import { candidateConfig } from '../../src/host/config.ts'
import { bindTitleExecutor } from '../../src/host/generate.ts'
import { chunks, fakeModel, request, titleSnapshot } from './fixtures/fake-model.mjs'
import { revision } from './fixtures/official-prompts.mjs'

const title = '改进会话标题管理'
// Count, full frame bytes, C5 bytes at 4096 and 8192. No real provider or persisted session.
const samples = [
  [12, 3957, 3957, 3957],
  [13, 4279, 3958, 4279],
  [25, 8143, 3966, 8143],
  [26, 8465, 3966, 8144],
  [50, 16193, 3966, 8152],
]

for (const [group, maxInputBytes, maxOutputTokens] of [
  ['A', 4096, 64],
  ['B1', 4096, 512],
  ['B1', 4096, 4096],
  ['B2', 8192, 4096],
  ['C5', 4096, 4096],
  ['C5', 8192, 4096],
]) {
  test(`T10: ${group} ${maxInputBytes}/${maxOutputTokens} checks every stage on the five M1 histories`, async (t) => {
    const { ctx, prepared, received, finished } = fakeModel(t, { respond: () => chunks(title) })
    const policy = resolveSessionTitleLlmConfig({
      maxInputBytes,
      maxOutputTokens,
      timeoutMs: 60000,
    })
    const generate =
      group === 'C5' ? bindTitleExecutor(ctx, { ...candidateConfig, ...policy }) : undefined
    const slot = generate ? undefined : bindSessionTitleModel(ctx, 'bundle')
    for (const [length, full, c4, c8] of samples) {
      const messages = Array.from({ length }, (_, i) => ({
        seq: 1 + 10 * i,
        text: '测'.repeat(100),
      }))
      const input = `Update the session title from this JSON object:\n${JSON.stringify({ currentTitle: title, messages })}`
      assert.equal(Buffer.byteLength(input), full)
      const events = []
      const req = request(events, {
        messages,
        currentTitle: titleSnapshot(title, 'provider', 1),
      })
      const messageSeqs = messages.map((m) => m.seq)
      const before = received.length
      // A/B replay just the official frame through the public executor, not a mounted generator.
      const run = generate
        ? generate(req)
        : executeSessionTitleLlm(ctx, policy, req, 'baseline', {
            slot,
            system: revision,
            input,
            messageSeqs,
          })
      const overflow = full > maxInputBytes
      if (!generate && overflow) {
        await assert.rejects(run, /exceeding maxInputBytes/)
        assert.equal(events.length, 0)
        assert.deepEqual(
          [prepared.length, received.length, finished.length],
          [before, before, before],
        )
        continue
      }
      const result = await run
      assert.deepEqual(
        events.map((e) => e.type),
        ['session/title-llm-request'],
      )
      for (const stage of [prepared, received, finished]) assert.equal(stage.length, before + 1)
      assert.equal(finished.at(-1), 'stop')
      const call = received.at(-1)
      const actual = call.messages[0].content[0].text
      assert.equal(call.system, revision)
      assert.equal(call.maxTokens, maxOutputTokens)
      assert.equal(events[0].data.maxTokens, maxOutputTokens)
      assert.equal(Buffer.byteLength(actual), maxInputBytes === 4096 ? c4 : c8)
      if (!overflow) assert.equal(actual, input)
      const rows = JSON.parse(actual.split('\n')[1]).messages
      assert.deepEqual(rows.at(-1), messages.at(-1))
      if (generate) {
        assert.equal(result.title, title)
        assert.deepEqual(
          result.messageSeqs,
          rows.map((m) => m.seq),
        )
        assert.deepEqual(events[0].data.messageSeqs, result.messageSeqs)
      } else {
        assert.equal(result.blocks[0].text, title)
        assert.deepEqual(events[0].data.messageSeqs, messageSeqs)
      }
    }
  })
}
