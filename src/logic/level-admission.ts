import { isLetterName } from './letter-words.js'
import { WIN_LIKE_PROPS } from './step/win.js'

import type { LevelData } from './types.js'

// Campaign admission: a level only earns a menu slot if a win condition
// can ever exist on its board. Win-like props (`win`/`end`/`done`, the
// same set checkWin honors) only come from rules, and every rule needs
// its word — so the word's presence is the boundary. The sole exception
// is letter units: contiguous letter cells spell dictionary words
// (letter-words.ts), so a board holding 'w','i','n' can form WIN without
// a win tile. Spawns (has/make/write/more) all reference words that
// already exist and can't bootstrap one.
export const levelHasWinCondition = (level: LevelData): boolean =>
  [...WIN_LIKE_PROPS].some((word) => levelHasWordTile(level, word))

// Admission-level word check: the literal word tile, or single-cell letter
// units holding the glyphs to spell it. Contiguity is a runtime concern —
// the same approximation levelHasWinCondition relies on.
export const levelHasWordTile = (level: LevelData, word: string): boolean => {
  const letterNames = new Set<string>()
  for (const item of level.items) {
    if (!item.isText) continue
    if (item.name === word) return true
    // Only single-cell letter units spell words — `ab`/`ba` digraphs and
    // `sharp`/`flat` note tiles contribute no glyphs.
    if (item.name.length === 1 && isLetterName(item.name)) {
      letterNames.add(item.name)
    }
  }
  return [...new Set(word)].every((ch) => letterNames.has(ch))
}
