import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { levels } from '../src/levels.js'
import { parseLevel } from '../src/logic/parse-level.js'
import { decodeReplayInput } from '../src/logic/replay-input.js'
import { createInitialState } from '../src/logic/state.js'
import { step } from '../src/logic/step.js'

import type { LevelData } from '../src/logic/types.js'

// Repeatable step() benchmark — reports the min per-step cost over N
// runs so ambient machine noise can't inflate the reading.
//   pnpm bench [runs]   (default 4)
//   pnpm bench --goldens [runs]  JSON percentiles over actual winning inputs.
// Both modes warm each board once. Golden timings include only synchronous
// step(), excluding parsing, initial state, undo, snapshots and hashing.
const goldenMode = process.argv[2] === '--goldens'
const runs = Number(process.argv[goldenMode ? 3 : 2] ?? 4)
if (!Number.isInteger(runs) || runs < 1) throw new Error('runs must be a positive integer')

const percentiles = (samples: number[]) => {
  samples.sort((a, b) => a - b)
  return {
    samples: samples.length,
    p50: samples[Math.floor(samples.length * 0.5)] ?? 0,
    p95: samples[Math.floor(samples.length * 0.95)] ?? 0,
    p99: samples[Math.floor(samples.length * 0.99)] ?? 0,
    max: samples.at(-1) ?? 0,
    total: samples.reduce((sum, value) => sum + value, 0),
  }
}

const measureGoldens = () => {
  const directory = new URL('../goldens/', import.meta.url).pathname
  const scenes = readdirSync(directory, { recursive: true })
    .filter((path) => path.endsWith('.json'))
    .sort()
    .map((path) => {
      const golden = JSON.parse(readFileSync(join(directory, path), 'utf8')) as {
        level: string
        levelIndex?: number
        levelData?: LevelData
        inputs: string
      }
      const level = golden.levelData ?? parseLevel(
        readFileSync(new URL(`../${golden.level}`, import.meta.url), 'utf8'),
      )
      return { path, golden, level }
    })

  const replay = (scene: (typeof scenes)[number]) => {
    const history = [createInitialState(scene.level, 0)]
    const samples: number[] = []
    let maxItems = scene.level.items.length
    let maxRules = 0
    for (const code of scene.golden.inputs) {
      const input = decodeReplayInput(code)
      if (input.kind === 'skip') continue
      if (input.kind === 'undo') {
        if (history.length > 1) history.pop()
        continue
      }
      const current = history.at(-1)
      if (!current) throw new Error(`missing replay state: ${scene.path}`)
      const start = performance.now()
      const result = step(current, input.direction)
      samples.push(performance.now() - start)
      if (result.changed) history.push(result.state)
      maxItems = Math.max(maxItems, result.state.items.length)
      maxRules = Math.max(maxRules, result.state.rules.length)
    }
    const status = history.at(-1)?.status
    if (status !== 'win') throw new Error(`golden did not win: ${scene.path}`)
    return { samples, maxItems, maxRules }
  }

  for (const scene of scenes) replay(scene)
  const all: number[] = []
  const rows = scenes.map((scene) => {
    const samples: number[] = []
    let maxItems = 0
    let maxRules = 0
    for (let run = 0; run < runs; run += 1) {
      const result = replay(scene)
      samples.push(...result.samples)
      maxItems = Math.max(maxItems, result.maxItems)
      maxRules = Math.max(maxRules, result.maxRules)
    }
    all.push(...samples)
    return {
      path: scene.path,
      levelIndex: scene.golden.levelIndex,
      title: scene.level.title,
      inputs: scene.golden.inputs.length,
      initialItems: scene.level.items.length,
      initialTexts: scene.level.items.filter((item) => item.isText).length,
      maxItems,
      maxRules,
      ...percentiles(samples),
    }
  })
  console.log(JSON.stringify({
    node: process.version,
    platform: `${process.platform}/${process.arch}`,
    scope: 'step() synchronous wall time in ms; no hash verification',
    warmupRuns: 1,
    runs,
    recordings: scenes.length,
    inputsPerRun: scenes.reduce((sum, scene) => sum + scene.golden.inputs.length, 0),
    all: percentiles(all),
    rows,
  }, null, 2))
}

if (goldenMode) {
  measureGoldens()
} else {
  const inputs = [
    'down',
    'left',
    'down',
    'right',
    'up',
    'left',
    null,
    'right',
  ] as const

  const measure = (
    level: ReturnType<typeof parseLevel>,
  ): number => {
    let state = createInitialState(level)
    const t0 = performance.now()
    let steps = 0
    for (let i = 0; i < 64 && state.status === 'playing'; i += 1) {
      state = step(state, inputs[i % inputs.length] ?? null).state
      steps += 1
    }
    return (performance.now() - t0) / Math.max(steps, 1)
  }

  const rows: { idx: number; title: string; ms: number }[] = []
  for (const [idx, src] of levels.entries()) {
    const level = parseLevel(src)
    measure(level) // warmup — let the JIT settle before timing
    let best = Infinity
    for (let r = 0; r < runs; r += 1) best = Math.min(best, measure(level))
    rows.push({ idx, title: level.title, ms: best })
  }
  rows.sort((a, b) => b.ms - a.ms)
  console.log(`min ms/step over ${runs} runs — slowest 20:`)
  for (const r of rows.slice(0, 20))
    console.log(
      `${r.ms.toFixed(2).padStart(6)}ms/step  [${r.idx}] ${r.title}`,
    )
}
