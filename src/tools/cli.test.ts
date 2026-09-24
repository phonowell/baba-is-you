import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { walkFiles } from './cli.js'

test('walkFiles follows a cyclic directory symlink once', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'walk-files-'))
  writeFileSync(path.join(root, 'a.json'), '')
  const sub = path.join(root, 'sub')
  mkdirSync(sub)
  writeFileSync(path.join(sub, 'b.json'), '')
  // sub/loop resolves back to root — a naive recursive walk never returns.
  symlinkSync(root, path.join(sub, 'loop'), 'dir')

  const files = walkFiles(root)
    .map((file) => path.relative(root, file))
    .sort()

  assert.deepEqual(files, ['a.json', path.join('sub', 'b.json')])
})
