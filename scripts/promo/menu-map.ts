// Compute menu positions for campaign levels — replicates the build's
// golden binding (app-golden-binding + build-single-html index logic)
// so a click on `li[data-level-index=<pos>]` lands on the wanted board.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { levels } from '../../src/levels.js'
import { parseLevel } from '../../src/logic/parse-level.js'
import { replayLevel } from '../../src/logic/replay.js'
import { bindGoldensToLevels } from '../../src/web/app-golden-binding.js'
import { orderMenuLevels } from '../../src/view/render-menu-html.js'
import { OUT, ROOT } from './paths.js'

import type { LevelData } from '../../src/logic/types.js'
import type { GoldenManifestEntry } from '../../src/web/app-goldens.js'

const GOLDENS = path.join(ROOT, 'goldens')

const walk = async (dir: string): Promise<string[]> => {
  const out: string[] = []
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...(await walk(p)))
    else if (e.name.endsWith('.json')) out.push(p)
  }
  return out
}

const levelData: LevelData[] = levels.map((l) => parseLevel(l))

const files = (await walk(GOLDENS)).sort()
const entries: GoldenManifestEntry[] = []
for (const file of files) {
  const golden = JSON.parse(await readFile(file, 'utf8'))
  const name = path
    .relative(GOLDENS, file)
    .replace(/\.json$/, '')
  const entry: GoldenManifestEntry = {
    name,
    inputs: golden.inputs,
    levelSource: golden.level,
  }
  if (golden.levelIndex !== undefined) entry.levelIndex = golden.levelIndex
  if (golden.levelData) entry.levelData = golden.levelData
  else entry.levelText = await readFile(path.join(ROOT, golden.level), 'utf8')
  entries.push(entry)
}

const goldens = entries
  .map((e) => ({
    name: e.name,
    inputs: e.inputs,
    // exactOptionalPropertyTypes: omit rather than set undefined
    ...(e.levelIndex !== undefined ? { levelIndex: e.levelIndex } : {}),
    level:
      e.levelData ??
      (e.levelText ? parseLevel(e.levelText) : undefined) ??
      (e.levelIndex !== undefined ? levelData[e.levelIndex] : undefined) ??
      ({ title: '', width: 0, height: 0, items: [] } as LevelData),
  }))
  .filter((g) => g.level.width > 0 && g.level.height > 0)

const binding = bindGoldensToLevels(goldens, levelData)
const solvable = new Set<number>()
levelData.forEach((level, i) => {
  const g = binding.forLevelIndex(i)
  if (!g) return
  if (replayLevel(level, g.inputs).finalStatus === 'win') solvable.add(i)
})

const order = orderMenuLevels(
  levels.map((_, i) => ({ hasSolution: solvable.has(i) })),
)

console.log(`campaign=${levels.length} solvable=${solvable.size}`)
for (const arg of process.argv.slice(2)) {
  const idx = Number(arg)
  console.log(
    `levelIndex=${idx} menuPos=${order.indexOf(idx)} title="${levelData[idx]?.title}"`,
  )
}
// dump the menu→campaign map next to the other generated artifacts so the
// capture script can click `li[data-level-index]` positions
const map = Object.fromEntries(order.map((lvl, pos) => [pos, lvl]))
await writeFile(
  path.join(OUT, 'menu-order.json'),
  JSON.stringify({ order, solvable: [...solvable] }),
)
console.log(`wrote ${path.relative(ROOT, path.join(OUT, 'menu-order.json'))}`)
void map
