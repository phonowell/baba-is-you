import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { parseLevel } from '../logic/parse-level.js'

import { forEachBoardTile } from './import-official-levels-binary.js'
import { convertOneLevel } from './import-official-levels-convert.js'
import { buildLevelTileMap } from './import-official-levels-tile-map.js'

import type { ParsedLayer } from './import-official-levels-binary.js'
import type { CanonicalObjectTable } from './import-official-levels-object-table.js'
import type { LdData } from './import-official-levels-parse.js'
import type { GlobalReference } from './import-official-levels-global-reference.js'

const makeLayer = (
  width: number,
  height: number,
  tiles: Array<[x: number, y: number, tileX: number, tileY: number]>,
): ParsedLayer => {
  const main = Buffer.alloc(width * height * 2, 255)
  for (const [x, y, tileX, tileY] of tiles) {
    const index = y * width + x
    main[index * 2] = tileX
    main[index * 2 + 1] = tileY
  }
  return { width, height, main, data: null }
}

const canon: CanonicalObjectTable = new Map([
  [
    'object000',
    {
      objectId: 'object000',
      name: 'rock',
      unittype: 'object',
      type: 0,
      tileX: 1,
      tileY: 2,
      layer: 0,
      tiling: 0,
      colour: [0, 0],
      active: undefined,
    },
  ],
])

const emptyGlobal: GlobalReference = {
  objectById: new Map(),
  tileCandidates: new Map(),
}

const makeLd = (): LdData => ({
  general: new Map([['name', 'test']]),
  currobjlist: new Map(),
  tiles: new Map(),
  levels: new Map(),
  paths: new Map(),
  icons: new Map(),
  images: new Map(),
  specials: new Map(),
})

describe('forEachBoardTile', () => {
  it('visits a layer whose dimensions differ from the first layer', () => {
    const layers = [
      makeLayer(4, 4, []),
      makeLayer(3, 3, [[1, 1, 5, 6]]),
    ]
    const visited: Array<{ tileX: number; tileY: number; x: number; y: number }> =
      []
    forEachBoardTile(layers, (_layer, tileX, tileY, x, y) => {
      visited.push({ tileX, tileY, x, y })
    })
    assert.deepEqual(visited, [{ tileX: 5, tileY: 6, x: 0, y: 0 }])
  })

  it('indexes each layer by its own width', () => {
    // Cropped cell (1,1) is index 4 under the layer's own width but
    // index 5 under the first layer's width — where a different tile
    // sits. Visiting with the wrong stride reads the neighbor's tile.
    const layers = [
      makeLayer(4, 4, []),
      makeLayer(3, 3, [
        [1, 1, 5, 6],
        [2, 1, 7, 8],
      ]),
    ]
    const visited: Array<{ tileX: number; tileY: number }> = []
    forEachBoardTile(layers, (_layer, tileX, tileY) => {
      visited.push({ tileX, tileY })
    })
    assert.deepEqual(visited, [{ tileX: 5, tileY: 6 }])
  })
})

describe('convertOneLevel', () => {
  it('keeps stacked identical units from separate layers', () => {
    const layers = [
      makeLayer(4, 4, [[1, 1, 1, 2]]),
      makeLayer(4, 4, [[1, 1, 1, 2]]),
    ]
    const { level } = convertOneLevel('test.l', makeLd(), layers, emptyGlobal, canon)
    const parsed = parseLevel(level.body)
    const rocks = parsed.items.filter((item) => item.name === 'rock')
    assert.equal(rocks.length, 2)
    assert.deepEqual(
      rocks.map(({ x, y }) => `${x},${y}`),
      ['0,0', '0,0'],
    )
  })
})

describe('buildLevelTileMap', () => {
  const textCanon: CanonicalObjectTable = new Map([
    [
      'object000',
      {
        objectId: 'object000',
        name: 'baba',
        unittype: 'text',
        type: 0,
        tileX: 3,
        tileY: 4,
        layer: 0,
        tiling: 0,
        colour: [0, 0],
        active: undefined,
      },
    ],
  ])

  it('keeps the canonical text type on a name-only [tiles] override', () => {
    const ld = makeLd()
    ld.tiles.set('object000_name', 'glyph')
    const tileMap = buildLevelTileMap(ld, emptyGlobal, textCanon)
    assert.deepEqual(tileMap.get('3,4'), { name: 'glyph', isText: true })
  })

  it('lets an explicit unittype override win over the canonical slot', () => {
    const ld = makeLd()
    ld.tiles.set('object000_name', 'glyph')
    ld.tiles.set('object000_unittype', 'object')
    const tileMap = buildLevelTileMap(ld, emptyGlobal, textCanon)
    assert.deepEqual(tileMap.get('3,4'), { name: 'glyph', isText: false })
  })
})
