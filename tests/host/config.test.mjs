import assert from 'node:assert/strict'
import { test } from 'node:test'
import { candidateConfig, resolveConfig } from '../../src/host/config.ts'

test('validates and snapshots the five explicit candidate values', () => {
  assert.deepEqual(candidateConfig, {
    maxInputBytes: 8192,
    maxOutputTokens: 4096,
    timeoutMs: 60000,
    targetWords: 5,
    targetCjkCharacters: 10,
  })
  const config = { ...candidateConfig, maxInputBytes: 1024, maxOutputTokens: 64 }
  const saved = resolveConfig(config)
  assert.deepEqual(saved, config)
  config.maxInputBytes = 1
  assert.equal(saved.maxInputBytes, 1024)
  assert.ok(Object.isFrozen(saved))
  assert.ok(Object.isFrozen(candidateConfig))
})

test('rejects missing, coerced, non-positive, fractional and unsafe values', () => {
  for (const key of Object.keys(candidateConfig)) {
    const partial = { ...candidateConfig }
    delete partial[key]
    assert.throws(() => resolveConfig(partial))
    for (const value of [null, undefined, 0, -1, 0.5, NaN, Infinity, 2 ** 53, '64', true, [1]]) {
      assert.throws(() => resolveConfig({ ...candidateConfig, [key]: value }))
    }
  }
  assert.equal(resolveConfig({ ...candidateConfig, timeoutMs: 2147483647 }).timeoutMs, 2147483647)
  assert.throws(() => resolveConfig({ ...candidateConfig, timeoutMs: 2147483648 }))
})

test('does not accept model overrides, unknown keys or inherited settings', () => {
  for (const value of [null, undefined, [], {}, Object.create(candidateConfig)]) {
    assert.throws(() => resolveConfig(value))
  }
  for (const key of ['provider', 'model', 'debug', 'SYNTHETIC_PRIVATE_FIELD']) {
    assert.throws(() => resolveConfig({ ...candidateConfig, [key]: 'ignored' }), {
      message: 'Invalid title configuration',
    })
  }
})

test('all five settings must be supplied directly by the configuration', () => {
  const { targetWords, ...other } = candidateConfig
  const inherited = Object.assign(Object.create({ targetWords }), other)
  assert.throws(() => resolveConfig(inherited))
  assert.throws(() => resolveConfig(Object.assign([], candidateConfig)))
})
