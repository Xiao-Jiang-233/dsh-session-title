import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import pkg from '../package.json' with { type: 'json' }

assert.ok(process.env.npm_execpath, 'Run this check with npm run check:pack')
const output = execFileSync(
  process.execPath,
  [process.env.npm_execpath, 'pack', '--dry-run', '--json', '--ignore-scripts'],
  { encoding: 'utf8' },
)

// npm can report a list or an object keyed by tarball name.
const [artifact] = Object.values(JSON.parse(output))
assert.equal(artifact.name, pkg.name)
const expected = [
  'LICENSE',
  'README.md',
  'SECURITY.md',
  'package.json',
  pkg.dsh.bundle.patch,
  pkg.exports['.'],
  pkg.exports['./client'],
  pkg.exports['./icon'],
  'locale/en.json',
  'locale/zh.json',
].map((file) => file.replace(/^\.\//, ''))
const packed = artifact.files.map((file) => file.path)
assert.deepEqual(packed.sort(), expected.sort())
console.log(`Verified ${packed.length} files in ${artifact.filename}`)
