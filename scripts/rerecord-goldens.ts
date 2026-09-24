#!/usr/bin/env tsx
// Re-records `goldens/*.json` snapshot fields after the serializeState
// format widens: replays each recorded input path under the current
// engine and rewrites initial/hashes/final/status in place. Level data
// and inputs are kept verbatim — the recording's authority is the path,
// the snapshots document engine behavior at record time.
//
// Usage: tsx scripts/rerecord-goldens.ts [--dir goldens]

import { readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

import { parseLevel } from '../src/logic/parse-level.js'
import { replayLevel } from '../src/logic/replay.js'
import { argValue, walkFiles } from '../src/tools/cli.js'

import type { LevelData } from '../src/logic/types.js'

const DIR = argValue('dir') ?? 'goldens'

type Golden = {
  level: string
  levelIndex?: number
  levelData?: LevelData
  inputs: string
  initial: string
  hashes: string[]
  final: string
  status: string
}

let recorded = 0
let failed = 0
for (const path of walkFiles(DIR).filter((f) => f.endsWith('.json')).sort()) {
  const name = relative(DIR, path).replace(/\.json$/, '')
  const golden = JSON.parse(readFileSync(path, 'utf8')) as Golden
  const level =
    golden.levelData ??
    parseLevel(readFileSync(join(DIR, '..', golden.level), 'utf8'))
  const result = replayLevel(level, golden.inputs)
  if (result.finalStatus !== 'win') {
    console.log(`✗ ${name}: replay ends in ${result.finalStatus} — kept as-is`)
    failed += 1
    continue
  }
  golden.initial = result.initial
  golden.hashes = result.hashes
  golden.final = result.snapshots[result.snapshots.length - 1] ?? ''
  golden.status = result.finalStatus
  writeFileSync(path, `${JSON.stringify(golden, null, 1)}\n`)
  recorded += 1
}
console.log(`rerecorded=${recorded} failed=${failed}`)
if (failed > 0) process.exit(1)
