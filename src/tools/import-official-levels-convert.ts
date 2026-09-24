import path from 'node:path'

import {
  parseDirection,
  toStatementKey,
  toTileKey,
} from './import-official-levels-parse.js'
import { buildLevelTileMap } from './import-official-levels-tile-map.js'
import {
  croppedBounds,
  forEachBoardTile,
} from './import-official-levels-binary.js'

import type { ParsedLayer } from './import-official-levels-binary.js'
import type { CanonicalObjectTable } from './import-official-levels-object-table.js'
import type { LdData, TileDescriptor } from './import-official-levels-parse.js'
import type { GlobalReference } from './import-official-levels-global-reference.js'

export type ConvertedLevel = { body: string; source: string }

export type TextTileCounts = {
  youTextCount: number
  winTextCount: number
  facingTextCount: number
}

export type ConvertedLevelMeta = {
  titleRaw: string
  textTiles: TextTileCounts
}

export type ConvertOneLevelResult = {
  level: ConvertedLevel
  unknownTileKeys: string[]
  meta: ConvertedLevelMeta
}

export const convertOneLevel = (
  fileName: string,
  ld: LdData,
  layers: ParsedLayer[],
  global: GlobalReference,
  canon: CanonicalObjectTable,
): ConvertOneLevelResult => {
  if (layers.length === 0) throw new Error(`No layer found in ${fileName}`)
  // Each layer emits coords relative to its own crop origin — size the
  // output board to the union so a layer larger than the first doesn't
  // push its tiles off the board.
  let width = 0
  let height = 0
  for (const layer of layers) {
    const bounds = croppedBounds(layer.width, layer.height)
    width = Math.max(width, bounds.width)
    height = Math.max(height, bounds.height)
  }

  const tileMap = buildLevelTileMap(ld, global, canon)
  // Coord → multiplicity: stacked same-kind units on separate input
  // layers share a cell and a statement key — a bare Set would collapse
  // them and silently change the imported board.
  const grouped = new Map<string, Map<string, number>>()
  const unknownTiles = new Set<string>()
  let youTextCount = 0
  let winTextCount = 0
  let facingTextCount = 0

  forEachBoardTile(layers, (layer, tileX, tileY, x, y, index) => {
    const tileKey = toTileKey(tileX, tileY)
    let resolved = tileMap.get(tileKey)
    if (!resolved) {
      unknownTiles.add(tileKey)
      resolved = {
        name: `tile_${tileX}_${tileY}`,
        isText: false,
      } satisfies TileDescriptor
    }
    if (resolved.isText) {
      if (resolved.name === 'you') youTextCount += 1
      if (resolved.name === 'win') winTextCount += 1
      if (resolved.name === 'facing') facingTextCount += 1
    }

    const dataValue = layer.data?.[index]
    const dir = resolved.isText ? undefined : parseDirection(dataValue)
    const key = toStatementKey(resolved, dir)
    const coords = grouped.get(key) ?? new Map<string, number>()
    const coordKey = `${x},${y}`
    coords.set(coordKey, (coords.get(coordKey) ?? 0) + 1)
    grouped.set(key, coords)
  })

  const titleRaw =
    ld.general.get('name') ??
    path.basename(fileName, '.l').replace(/level$/i, '')
  const title = titleRaw.toUpperCase()
  const lines = [
    `Title ${title};`,
    `Size ${width}x${height};`,
    'Background transparent;',
  ]

  const keys = Array.from(grouped.keys()).sort((a, b) => a.localeCompare(b))
  for (const key of keys) {
    const coords = grouped.get(key)
    if (!coords?.size) continue
    const repeated = [...coords.entries()].flatMap(([coord, count]) =>
      Array.from({ length: count }, () => coord),
    )
    lines.push(`${key} ${repeated.join(' ')};`)
  }

  return {
    level: {
      source: fileName,
      body: lines.join('\n'),
    },
    unknownTileKeys: Array.from(unknownTiles).sort((a, b) =>
      a.localeCompare(b),
    ),
    meta: {
      titleRaw,
      textTiles: {
        youTextCount,
        winTextCount,
        facingTextCount,
      },
    },
  }
}
