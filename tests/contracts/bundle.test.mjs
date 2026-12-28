import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { parse } from 'yaml'
import pkg from '../../package.json' with { type: 'json' }

test('the development package credits the MIT author without publishing an email', () => {
  const author = 'Xiao-Jiang-233'
  assert.equal(pkg.private, true)
  assert.equal(pkg.license, 'MIT')
  assert.deepEqual(pkg.author, { name: author, url: `https://github.com/${author}` })
  assert.ok(!Object.hasOwn(pkg.bugs, 'email'))

  const license = readFileSync('LICENSE', 'utf8')
  assert.ok(license.includes(`Copyright (c) 2026 ${author}`))
})

test('the bundle only inserts its own row and leaves existing providers alone', () => {
  const patch = parse(readFileSync(pkg.dsh.bundle.patch, 'utf8'))
  assert.equal(pkg.name, '@littlesirius/dsh-session-title')
  assert.deepEqual(patch, [{ insert: [{ id: 'dsh-session-title', name: pkg.name }] }])
})

test('the package root exposes an inert Host plugin', async () => {
  const host = await import(pkg.name)
  assert.equal(host.name, pkg.name)
  assert.equal(typeof host.apply, 'function')
  await host.apply(Object.freeze({}))
})

test('the Web entry registers one lazy module under the package name', () => {
  assert.equal(pkg.dsh.client.platform, 'web')
  const script = readFileSync(pkg.exports['./client'], 'utf8')
  const registrations = []
  const window = { __ModuleLoader__: { load: (entry) => registrations.push(entry) } }
  runInNewContext(script, { window }, { filename: 'client.js', timeout: 1000 })
  assert.equal(registrations.length, 1)
  const [entry] = registrations
  assert.equal(entry.id, pkg.name)
  const client = entry.factory()
  assert.equal(client.name, pkg.name)
  assert.equal(typeof client.apply, 'function')
  client.apply(Object.freeze({}))
})

test('both plugin descriptions and the icon resolve through public exports', () => {
  for (const lang of ['zh', 'en']) {
    const url = new URL(import.meta.resolve(`${pkg.name}/locale/${lang}.json`))
    const { meta } = JSON.parse(readFileSync(url, 'utf8'))
    assert.ok(meta.title.trim())
    assert.ok(meta.description.trim())
  }
  const icon = readFileSync(new URL(import.meta.resolve(`${pkg.name}/icon`)))
  assert.ok(icon.length <= 256 * 1024)
  assert.match(icon.toString('utf8'), /^<svg\b/)
})

test('the scaffold needs neither a runtime dependency nor an install hook', () => {
  assert.deepEqual(pkg.dependencies ?? {}, {})
  for (const hook of ['preinstall', 'install', 'postinstall', 'prepare']) {
    assert.ok(!Object.hasOwn(pkg.scripts, hook), `Unexpected hook: ${hook}`)
  }
})
