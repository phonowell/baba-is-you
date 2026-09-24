import {
  levelItemSignature,
  normalizeLevelTitle,
} from '../logic/helpers.js'

import type { LevelData } from '../logic/types.js'

// The slice of a golden the binding needs — the manifest's GoldenReplay
// satisfies it; tests substitute plain fixtures.
type GoldenWithLevel = {
  level: LevelData
  // Solver-emitted records pin the campaign level they were generated
  // on; an explicit index beats title/signature inference.
  levelIndex?: number
}

const titleKey = (level: LevelData): string =>
  `${normalizeLevelTitle(level.title)}|${level.width}x${level.height}`

// Exported for the golden store's loadedForLevel signature fallback —
// the binding itself is a build-time/test-side tool now.
export const itemSignature = levelItemSignature

export type GoldenLevelBinding<G> = {
  // Campaign board entered from a map icon — the index is the level's
  // identity, resolved once at bind time.
  forLevelIndex: (index: number) => G | undefined
  // A level object outside the campaign list (a replay's own recorded
  // layout) — matched by identity, then by layout signature.
  forLevel: (level: LevelData) => G | undefined
}

export const bindGoldensToLevels = <G extends GoldenWithLevel>(
  goldens: readonly G[],
  levels: readonly LevelData[],
): GoldenLevelBinding<G> => {
  const indicesBy = (
    keyOf: (level: LevelData) => string,
  ): Map<string, number[]> => {
    const map = new Map<string, number[]>()
    levels.forEach((level, index) => {
      const key = keyOf(level)
      map.set(key, [...(map.get(key) ?? []), index])
    })
    return map
  }
  const byTitle = indicesBy(titleKey)
  const bySignature = indicesBy(itemSignature)

  const forIndex = new Map<number, G>()
  const forSignature = new Map<string, G>()

  for (const golden of goldens) {
    const signature = itemSignature(golden.level)
    const signatureHits = bySignature.get(signature) ?? []
    const titleHits = byTitle.get(titleKey(golden.level)) ?? []
    // The recorded layout is the binding's ground truth: a unique
    // signature match binds outright, and among duplicate boards a
    // unique title disambiguates. A bare title match must NOT pin the
    // recording — a level edit leaves the same title+size over a
    // different board, and binding a stale golden there would offer a
    // solution for a layout the player isn't playing.
    let index: number | undefined
    if (signatureHits.length === 1) {
      index = signatureHits[0]
    } else if (signatureHits.length > 1) {
      const titled = signatureHits.filter((i) => titleHits.includes(i))
      if (titled.length === 1) index = titled[0]
    }
    if (index !== undefined && !forIndex.has(index)) {
      forIndex.set(index, golden)
    }
    if (!forSignature.has(signature)) forSignature.set(signature, golden)
  }

  // Solver-emitted goldens carry their campaign index — the pin wins
  // the slot over any inferred binding, but only while the recorded
  // layout still matches that level's board; a diverged pin is stale.
  for (const golden of goldens) {
    if (golden.levelIndex === undefined || golden.levelIndex >= levels.length)
      continue
    const pinned = levels[golden.levelIndex]
    if (pinned && itemSignature(pinned) === itemSignature(golden.level))
      forIndex.set(golden.levelIndex, golden)
  }

  return {
    forLevelIndex: (index) => forIndex.get(index),
    forLevel: (level) =>
      goldens.find((golden) => golden.level === level) ??
      forSignature.get(itemSignature(level)),
  }
}
