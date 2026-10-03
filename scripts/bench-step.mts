import { levels } from '../src/levels.js'
import { parseLevel } from '../src/logic/parse-level.js'
import { createInitialState } from '../src/logic/state.js'
import { step } from '../src/logic/step.js'

// Repeatable step() benchmark — reports the min per-step cost over N
// runs so ambient machine noise can't inflate the reading.
//   pnpm bench [runs]   (default 4)
const runs = Number(process.argv[2] ?? 4)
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
