import assert from 'node:assert/strict'
import test from 'node:test'

import { advanceNodeGeometries } from '../board-3d-renderer-materials.js'
import {
  buildVolumeCells,
  buildVoxelVolumeGeometry,
  mergeFrameGeometries,
  slabVolume,
  spriteVolumes,
  voxelDrawRect,
  voxelVolumeSoup,
} from './voxel.js'

import type { PixelFrame } from './types.js'
import type { VoxelVolumeArgs, VoxelVolumeBuildOptions } from './voxel.js'

const SHADE = { front: 1, top: 1.2, side: 0.7, bottom: 0.5, back: 0.35 }

const options = (overrides: Partial<VoxelVolumeBuildOptions> = {}): VoxelVolumeBuildOptions => ({
  drawX: -0.5,
  drawY: 0.5,
  texel: 1 / 24,
  frameFrontZ: 0.11,
  shade: SHADE,
  ...overrides,
})

const quadCount = (soup: { indices: number[] }): number => soup.indices.length / 6

const singleCell: PixelFrame = ['a']
const block2x2: PixelFrame = ['aa', 'aa']
const ring3x3: PixelFrame = ['aaa', 'a.a', 'aaa']

const PALETTE = { a: '#808080' }

test('voxel soup emits all six faces of a single cube', () => {
  const soup = voxelVolumeSoup({ frame: singleCell, palette: PALETTE }, options())
  assert.equal(quadCount(soup), 6)
})

test('voxel soup merges a solid 2x2x2 block into six exterior rectangles', () => {
  const soup = voxelVolumeSoup(
    { frame: block2x2, palette: PALETTE, volume: { backSlices: [block2x2] } },
    options(),
  )
  assert.equal(quadCount(soup), 6)
})

test('voxel soup keeps boundary-only side walls on a flat layer', () => {
  const soup = voxelVolumeSoup({ frame: block2x2, palette: PALETTE }, options())
  assert.equal(quadCount(soup), 6)
})

test('voxel soup culls contact faces between stacked layers', () => {
  const soup = voxelVolumeSoup(
    { frame: singleCell, palette: PALETTE, volume: { backSlices: [singleCell] } },
    options(),
  )
  assert.equal(quadCount(soup), 6)
})

test('voxel soup keeps holes open through a hollow ring', () => {
  const frameFrontZ = 0.11
  const texel = 1
  const soup = voxelVolumeSoup(
    { frame: ring3x3, palette: PALETTE },
    options({ drawX: 0, drawY: 0, texel, frameFrontZ }),
  )
  // Four front/back rectangles, four outer walls and four hole walls.
  assert.equal(quadCount(soup), 16)
  // The hole cell is grid (1,1): world x in [1,2], y in [-2,-1]. No back-face
  // vertex may sit strictly inside that rect, or the hole would be plugged.
  const zBack = frameFrontZ - texel
  for (let i = 0; i < soup.positions.length; i += 3) {
    const x = soup.positions[i]!
    const y = soup.positions[i + 1]!
    const z = soup.positions[i + 2]!
    if (z !== zBack) continue
    const insideHole = x > 1 && x < 2 && y > -2 && y < -1
    assert.equal(insideHole, false, `back vertex inside hole at ${x},${y}`)
  }
})

test('voxel rectangles preserve every colored exterior unit face and outward winding', () => {
  const palette = { a: '#808080', b: '#4080c0', c: '#c04080' }
  const samples: VoxelVolumeArgs[] = [
    { frame: ['aab', 'a.b', 'ccb'], palette },
    {
      frame: ['aaa', 'a.a', 'aaa'],
      palette,
      volume: {
        frontSlices: [['b.b', '.b.', 'b.b']],
        backSlices: [['aaa', 'a.a', 'aaa'], ['.c.', 'ccc', '.c.']],
      },
      overlays: [{ frame: ['cc', 'c.'], palette, dx: -1, dy: -1 }],
    },
    { frame: ['ab', 'ba'], palette, volume: { frame: ['.a.', 'bbb'], backSlices: [['aaa']] } },
  ]
  // This reference enumerates each voxel's six neighbors, independently of
  // rectangle grouping. Expanding emitted rectangles back to unit faces also
  // detects overlaps, sealed holes, color bleeding and wrong-depth merges.
  for (const [sampleIndex, sample] of samples.entries()) {
    const outlineColor = sampleIndex === 0 ? '#101010' : undefined
    const cells = buildVolumeCells(sample, outlineColor)
    const decoded = [...cells].map(([key, color]) => ({
      position: [(key % 2048) - 512, Math.floor(key / 2048) % 2048 - 512, Math.floor(key / 4194304) - 128],
      color,
    }))
    const occupied = new Set(decoded.map(({ position }) => position.join(',')))
    const expected: string[] = []
    const faceKey = (center: number[], normal: number[], color: number[]) =>
      `${center.join(',')}:${normal.join(',')}:${color.join(',')}`
    for (const { position, color } of decoded) {
      for (let axis = 0; axis < 3; axis += 1) {
        for (const sign of [-1, 1]) {
          const neighbor = [...position]
          neighbor[axis] = neighbor[axis]! + sign
          if (occupied.has(neighbor.join(','))) continue
          const normal = [0, 0, 0]
          normal[axis] = axis === 0 ? sign : -sign
          const center = [position[0]! + 0.5, -position[1]! - 0.5, -position[2]! - 0.5]
          center[axis] = center[axis]! + normal[axis]! / 2
          const shade = axis === 0 ? SHADE.side : axis === 1
            ? sign < 0 ? SHADE.top : SHADE.bottom
            : sign < 0 ? SHADE.front : SHADE.back
          expected.push(faceKey(center, normal, color.map((channel) => Math.min(1, channel * shade))))
        }
      }
    }
    const soup = voxelVolumeSoup(sample, options({ drawX: 0, drawY: 0, frameFrontZ: 0, texel: 1, outlineColor }))
    const actual: string[] = []
    for (let first = 0; first < soup.positions.length; first += 12) {
      const points = [0, 3, 6, 9].map((offset) => soup.positions.slice(first + offset, first + offset + 3))
      const normal = soup.normals.slice(first, first + 3)
      const color = soup.colors.slice(first, first + 3)
      for (let offset = 3; offset < 12; offset += 3) {
        assert.deepEqual(soup.normals.slice(first + offset, first + offset + 3), normal)
        assert.deepEqual(soup.colors.slice(first + offset, first + offset + 3), color)
      }
      const a = points[0]!
      const ab = points[1]!.map((value, axis) => value - a[axis]!)
      const ac = points[2]!.map((value, axis) => value - a[axis]!)
      const cross = [ab[1]! * ac[2]! - ab[2]! * ac[1]!, ab[2]! * ac[0]! - ab[0]! * ac[2]!, ab[0]! * ac[1]! - ab[1]! * ac[0]!]
      assert.ok(cross.reduce((dot, value, axis) => dot + value * normal[axis]!, 0) > 0, 'outward triangle winding')
      const axis = normal.findIndex((value) => value !== 0)
      const u = (axis + 1) % 3
      const v = (axis + 2) % 3
      const low = [0, 1, 2].map((index) => Math.min(...points.map((point) => point[index]!)))
      const high = [0, 1, 2].map((index) => Math.max(...points.map((point) => point[index]!)))
      for (let x = low[u]!; x < high[u]!; x += 1) {
        for (let y = low[v]!; y < high[v]!; y += 1) {
          const center = [...low]
          center[u] = x + 0.5
          center[v] = y + 0.5
          actual.push(faceKey(center, normal, color))
        }
      }
    }
    assert.deepEqual(actual.sort(), expected.sort(), `sample ${sampleIndex} exterior coverage`)
  }
})

test('voxel soup bakes face shading into vertex colors', () => {
  const soup = voxelVolumeSoup({ frame: singleCell, palette: PALETTE }, options())
  const colorAt = (vertexIx: number): number => soup.colors[vertexIx * 3]!
  // Palette hex is decoded sRGB -> linear before shading is multiplied in.
  const base = ((128 / 255 + 0.055) / 1.055) ** 2.4
  // First emitted quad is the front face (shade 1.0).
  assert.ok(Math.abs(colorAt(0) - base) < 1e-6)
  // Find a top-face vertex: normal +y.
  const topIx = soup.normals.findIndex((n, i) => i % 3 === 1 && n === 1) / 3
  assert.ok(Math.abs(colorAt(topIx) - base * 1.2) < 1e-6)
})

test('overlays stack as slices in front of authored front slices', () => {
  const cells = buildVolumeCells({
    frame: singleCell,
    palette: PALETTE,
    volume: { frontSlices: [singleCell] },
    overlays: [
      { frame: singleCell, palette: PALETTE, dx: 0, dy: 0 },
      { frame: singleCell, palette: PALETTE, dx: 0, dy: 0 },
    ],
  })
  // z layers: overlays -3,-2, frontSlice -1, frame 0
  const layers = new Set(
    [...cells.keys()].map((key) => Math.floor(key / 4194304)),
  )
  assert.equal(layers.size, 4)
})

test('voxel soup places overlay relief in front of the front surface', () => {
  const texel = 1 / 24
  const soup = voxelVolumeSoup(
    {
      frame: singleCell,
      palette: PALETTE,
      overlays: [{ frame: singleCell, palette: PALETTE, dx: 0, dy: 0 }],
    },
    options({ frameFrontZ: 0.11 }),
  )
  const maxZ = Math.max(...soup.positions.filter((_, i) => i % 3 === 2))
  assert.ok(Math.abs(maxZ - (0.11 + texel)) < 1e-6)
})

test('slabVolume stacks identical slices for flat tiles', () => {
  const volume = slabVolume(block2x2, 2)
  assert.deepEqual(volume.backSlices, [block2x2, block2x2])
})

test('spriteVolumes prefers authored volumes and wobbles the base volume', () => {
  const frame: PixelFrame = ['....', '.aa.', '.aa.', '....']
  const back: PixelFrame = ['....', '....', '.aa.', '....']
  const sprite = {
    palette: PALETTE,
    frames: [frame],
    volumes: [{ backSlices: [back] }],
  }
  const volumes = spriteVolumes(sprite, () => ({}))
  assert.equal(volumes.length, 3)
  // Frame 0 keeps the authored volume; derived frames wobble it down/up by 1.
  assert.deepEqual(volumes[0]!.backSlices![0], back)
  assert.deepEqual(volumes[1]!.backSlices![0], ['....', '....', '....', '.aa.'])
  assert.deepEqual(volumes[2]!.backSlices![0], ['....', '.aa.', '....', '....'])
})

test('spriteVolumes falls back for authored frames that lack a volume', () => {
  const f0: PixelFrame = ['....', '.aa.', '.aa.', '....']
  const f1: PixelFrame = ['....', '.aa.', '....', '....']
  const sprite = { palette: PALETTE, frames: [f0, f1] }
  const calls: PixelFrame[] = []
  const volumes = spriteVolumes(sprite, (frame) => {
    calls.push(frame)
    return { backSlices: [frame] }
  })
  assert.equal(volumes.length, 3)
  // Frame 1 falls back from its own frame, not the base frame.
  assert.deepEqual(calls, [f0, f1])
  assert.deepEqual(volumes[1]!.backSlices![0], f1)
})

test('voxelDrawRect centers content bounds at uniform texel scale', () => {
  const full = voxelDrawRect({ minX: 0, minY: 0, maxX: 23, maxY: 23 }, 1)
  assert.ok(Math.abs(full.drawX + 0.5) < 1e-6)
  assert.ok(Math.abs(full.drawY - 0.5) < 1e-6)
  assert.ok(Math.abs(full.texel - 1 / 24) < 1e-6)

  const half = voxelDrawRect({ minX: 6, minY: 6, maxX: 17, maxY: 17 }, 1)
  // 12x12 content centered: texel = 1/12, grid origin shifts by minX.
  assert.ok(Math.abs(half.texel - 1 / 12) < 1e-6)
  assert.ok(Math.abs(half.drawX - (-0.5 - 6 / 12)) < 1e-6)
  assert.ok(Math.abs(half.drawY - (0.5 + 6 / 12)) < 1e-6)
})

test('mergeFrameGeometries tags vertices per frame and offsets indices', () => {
  const g0 = buildVoxelVolumeGeometry({ frame: singleCell, palette: PALETTE }, options())
  const g1 = buildVoxelVolumeGeometry({ frame: block2x2, palette: PALETTE }, options())
  const g2 = buildVoxelVolumeGeometry({ frame: ring3x3, palette: PALETTE }, options())
  const merged = mergeFrameGeometries([g0, g1, g2])

  const n0 = g0.getAttribute('position').count
  const n1 = g1.getAttribute('position').count
  const n2 = g2.getAttribute('position').count
  assert.equal(merged.getAttribute('position').count, n0 + n1 + n2)
  assert.equal(merged.getAttribute('color').count, n0 + n1 + n2)

  const tag = merged.getAttribute('aFrameIx')
  assert.ok(tag)
  assert.equal(tag.count, n0 + n1 + n2)
  // The tag stream splits exactly on frame boundaries.
  assert.equal(tag.getX(0), 0)
  assert.equal(tag.getX(n0 - 1), 0)
  assert.equal(tag.getX(n0), 1)
  assert.equal(tag.getX(n0 + n1), 2)
  assert.equal(tag.getX(n0 + n1 + n2 - 1), 2)

  // Every merged vertex is referenced: the highest index equals the
  // last vertex of the last frame.
  const index = merged.getIndex()
  assert.ok(index)
  let max = 0
  for (let i = 0; i < index.count; i += 1) max = Math.max(max, index.getX(i))
  assert.equal(max, n0 + n1 + n2 - 1)
})

test('advanceNodeGeometries advances frameIndex and outline geometry through the cycle', () => {
  const g0 = { id: 'g0' }
  const g1 = { id: 'g1' }
  const g2 = { id: 'g2' }
  const animated = {
    outline: { geometry: g0 },
    frameGeometries: [g0, g1, g2],
    frameIndex: 0,
    idleFrameOffset: 0,
  }
  const still = {
    outline: { geometry: g0 },
    frameGeometries: [g0],
    frameIndex: 0,
    idleFrameOffset: 0,
  }
  const nodes = new Map([
    [1, animated],
    [2, still],
  ]) as never

  assert.equal(advanceNodeGeometries(nodes, 1), 1)
  assert.equal(animated.frameIndex, 1)
  assert.equal(animated.outline.geometry, g1)
  assert.equal(advanceNodeGeometries(nodes, 1), 0)
  assert.equal(advanceNodeGeometries(nodes, 2), 1)
  assert.equal(animated.frameIndex, 2)
  assert.equal(animated.outline.geometry, g2)
})

test('advanceNodeGeometries staggers the cycle per node frame offset', () => {
  const g0 = { id: 'g0' }
  const g1 = { id: 'g1' }
  const g2 = { id: 'g2' }
  const inPhase = {
    outline: { geometry: g0 },
    frameGeometries: [g0, g1, g2],
    frameIndex: 0,
    idleFrameOffset: 0,
  }
  const aheadTwo = {
    outline: { geometry: g0 },
    frameGeometries: [g0, g1, g2],
    frameIndex: 0,
    idleFrameOffset: 2,
  }
  const nodes = new Map([
    [1, inPhase],
    [2, aheadTwo],
  ]) as never

  advanceNodeGeometries(nodes, 0)
  assert.equal(inPhase.frameIndex, 0)
  assert.equal(inPhase.outline.geometry, g0)
  assert.equal(aheadTwo.frameIndex, 2)
  assert.equal(aheadTwo.outline.geometry, g2)

  advanceNodeGeometries(nodes, 1)
  assert.equal(inPhase.frameIndex, 1)
  assert.equal(inPhase.outline.geometry, g1)
  assert.equal(aheadTwo.frameIndex, 0)
  assert.equal(aheadTwo.outline.geometry, g0)
})
