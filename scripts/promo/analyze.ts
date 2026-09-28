// Analyze goldens: diff consecutive states — text pushes, transforms,
// rule-relevant churn, status transitions.
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { replayLevel } from '../../src/logic/replay.js'
import { parseLevel } from '../../src/logic/parse-level.js'
import { createInitialState } from '../../src/logic/state.js'
import { ROOT } from './paths.js'

import type { LevelData } from '../../src/logic/types.js'

const candidates = process.argv.slice(2)

type Pos = { x: number; y: number; name: string; isText: boolean }

for (const name of candidates) {
  const golden = JSON.parse(
    await readFile(path.join(ROOT, 'goldens', `${name}.json`), 'utf8'),
  )
  let level: LevelData | undefined = golden.levelData
  if (!level && golden.level) {
    level = parseLevel(await readFile(path.join(ROOT, golden.level), 'utf8'))
  }
  if (!level) {
    console.log(`${name}: no level data`)
    continue
  }
  const result = replayLevel(level, golden.inputs)
  const initial = createInitialState(level, 0)
  const seq = [initial, ...result.states]
  console.log(
    `\n=== ${name} | levelIndex=${golden.levelIndex} | "${level.title}" ${level.width}x${level.height} | inputs=${golden.inputs} | final=${result.finalStatus}`,
  )
  let pushSteps = 0
  let transformSteps = 0
  for (let i = 1; i < seq.length; i++) {
    const before = new Map<number, Pos>()
    for (const it of seq[i - 1]!.items)
      before.set(it.id, { x: it.x, y: it.y, name: it.name, isText: it.isText })
    const pushedTexts: string[] = []
    const transforms: string[] = []
    const movedYou: string[] = []
    for (const it of seq[i]!.items) {
      const b = before.get(it.id)
      if (!b) continue
      if (b.name !== it.name) transforms.push(`${b.name}→${it.name}`)
      else if (b.x !== it.x || b.y !== it.y) {
        if (it.isText || b.isText) pushedTexts.push(it.name)
        else movedYou.push(it.name)
      }
    }
    const died = [...before.keys()].filter(
      (id) => !seq[i]!.items.some((it) => it.id === id),
    )
    const tags: string[] = []
    if (pushedTexts.length) {
      pushSteps++
      tags.push(`PUSH-TEXT:${[...new Set(pushedTexts)].join(',')}`)
    }
    if (transforms.length) {
      transformSteps++
      tags.push(`XFORM:${[...new Set(transforms)].join(',')}`)
    }
    if (died.length) tags.push(`GONE:${died.length}`)
    const st = seq[i]!.status
    if (st !== 'playing') tags.push(`>>> ${st.toUpperCase()}`)
    if (tags.length) console.log(`  step ${String(i - 1).padStart(2)} '${golden.inputs[i - 1]}'  ${tags.join('  ')}`)
  }
  console.log(`  pushSteps=${pushSteps} transformSteps=${transformSteps}`)
}
