import { BufferAttribute, BufferGeometry } from 'three'

import type { Material } from 'three'

import {
  WOBBLE_PHASES,
  spriteFrames,
  wobbleShift,
  wobbleVolume,
} from './derive.js'
import { forEachPixel } from './blit.js'

import type { FrameBounds, PixelFrame, PixelSprite, PixelVolume } from './types.js'

export type VoxelFaceShade = {
  front: number
  top: number
  side: number
  bottom: number
  back: number
}

export type VoxelBounds = FrameBounds

// World placement of the sprite grid inside the [-size/2, +size/2] card area:
// content bounds are centered, matching the texture path's draw rect.
export const voxelDrawRect = (
  bounds: VoxelBounds,
  size: number,
): { drawX: number; drawY: number; texel: number } => {
  const width = bounds.maxX - bounds.minX + 1
  const height = bounds.maxY - bounds.minY + 1
  const texel = size / Math.max(width, height)
  return {
    drawX: -size / 2 + (size - width * texel) / 2 - bounds.minX * texel,
    drawY: size / 2 - (size - height * texel) / 2 + bounds.minY * texel,
    texel,
  }
}

// One sprite-grid layer merged into the voxel volume at its own depth —
// authored slices use the sprite palette at dx/dy 0; arrow reliefs carry
// their own palette and grid-space offset.
export type VolumeSlice = {
  frame: PixelFrame
  palette: Record<string, string>
  dx: number
  dy: number
}

export type VoxelVolumeArgs = {
  frame: PixelFrame
  palette: Record<string, string>
  volume?: PixelVolume | undefined
  // Relief slices stacked in front of the volume's own front slices (each
  // one voxel thick) — the direction arrow and its dark backing pad.
  overlays?: readonly VolumeSlice[]
}

export type VoxelVolumeBuildOptions = {
  // Result of voxelDrawRect for the union content bounds.
  drawX: number
  drawY: number
  texel: number
  // World z of the frame plane's front face; the volume grows backward in
  // texel steps and frontSlices/overlays protrude past it toward camera.
  frameFrontZ: number
  shade: VoxelFaceShade
  // When set, empty cells adjacent to the frame-plane silhouette are filled
  // with this color — a flat one-voxel outline rim that keeps the sprite
  // readable against the board.
  outlineColor?: string | undefined
}

// Raw vertex soup kept separate from BufferGeometry assembly so the cell/face
// math stays unit-testable without constructing three.js attributes.
export type VoxelVertexSoup = {
  positions: number[]
  normals: number[]
  colors: number[]
  indices: number[]
}

// Palette hexes are authored in sRGB; vertex colors are consumed as linear
// values by the lighting pipeline, so decode them or every sprite renders a
// washed-out step brighter than intended.
const srgbChannelToLinear = (channel: number): number =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4

const hexToLinearRgb = (hex: string): [number, number, number] => [
  srgbChannelToLinear(Number.parseInt(hex.slice(1, 3), 16) / 255),
  srgbChannelToLinear(Number.parseInt(hex.slice(3, 5), 16) / 255),
  srgbChannelToLinear(Number.parseInt(hex.slice(5, 7), 16) / 255),
]

const pushQuad = (
  soup: VoxelVertexSoup,
  corners: readonly (readonly [number, number, number])[],
  normal: readonly [number, number, number],
  color: readonly [number, number, number],
  shade: number,
): void => {
  const base = soup.positions.length / 3
  for (const [x, y, z] of corners) {
    soup.positions.push(x, y, z)
    soup.normals.push(normal[0], normal[1], normal[2])
    soup.colors.push(
      Math.min(1, color[0] * shade),
      Math.min(1, color[1] * shade),
      Math.min(1, color[2] * shade),
    )
  }
  soup.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
}

const cellKey = (x: number, y: number): number => (y + 512) * 2048 + (x + 512)

// 3D occupancy key: z layers sit in the high bits (±128 around the frame
// plane), x/y reuse the 2D cell packing.
const LAYER_OFFSET = 128
const cellKey3 = (x: number, y: number, z: number): number =>
  ((z + LAYER_OFFSET) * 2048 + (y + 512)) * 2048 + (x + 512)

const decodeCell = (key: number): [number, number] => [
  (key % 2048) - 512,
  Math.floor(key / 2048) - 512,
]

const decodeCell3 = (key: number): [number, number, number] => [
  (key % 2048) - 512,
  Math.floor(key / 2048) % 2048 - 512,
  Math.floor(key / 4194304) - LAYER_OFFSET,
]

const paintedCells = (
  frame: PixelFrame,
  palette: Record<string, string>,
  dx = 0,
  dy = 0,
): Map<number, [number, number, number]> => {
  const cells = new Map<number, [number, number, number]>()
  forEachPixel(frame, palette, (x, y, color) => {
    cells.set(cellKey(x + dx, y + dy), hexToLinearRgb(color))
  })
  return cells
}

// Expands the cell map in place by a one-cell ring of outline cells on
// every silhouette-adjacent empty position.
const addOutlineRing = (
  cells: Map<number, [number, number, number]>,
  color: [number, number, number],
): void => {
  const ring: number[] = []
  for (const key of cells.keys()) {
    const cx = (key % 2048) - 512
    const cy = Math.floor(key / 2048) - 512
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue
        const nk = cellKey(cx + dx, cy + dy)
        if (!cells.has(nk)) ring.push(nk)
      }
    }
  }
  for (const key of ring) {
    if (!cells.has(key)) cells.set(key, color)
  }
}

const mergeSlice = (
  cells: Map<number, [number, number, number]>,
  slice: VolumeSlice,
  z: number,
): void => {
  for (const [key, color] of paintedCells(slice.frame, slice.palette, slice.dx, slice.dy)) {
    const [cx, cy] = decodeCell(key)
    cells.set(cellKey3(cx, cy, z), color)
  }
}

// Occupancy map for the whole volume: z=0 is the sprite frame (with the
// outline rim) unless the volume supplies its own sculpted midsection —
// then no outline is emitted (the sculpture carries its own edges).
// Authored slices stack behind/in front, relief overlays outermost.
export const buildVolumeCells = (
  args: VoxelVolumeArgs,
  outlineColor?: string,
): Map<number, [number, number, number]> => {
  const cells = new Map<number, [number, number, number]>()
  const plane = paintedCells(args.volume?.frame ?? args.frame, args.palette)
  if (outlineColor && !args.volume?.frame) addOutlineRing(plane, hexToLinearRgb(outlineColor))
  for (const [key, color] of plane) {
    const [cx, cy] = decodeCell(key)
    cells.set(cellKey3(cx, cy, 0), color)
  }
  const bodySlice = (frame: PixelFrame): VolumeSlice => ({
    frame,
    palette: args.palette,
    dx: 0,
    dy: 0,
  })
  args.volume?.backSlices?.forEach((slice, i) => {
    mergeSlice(cells, bodySlice(slice), i + 1)
  })
  args.volume?.frontSlices?.forEach((slice, i) => {
    mergeSlice(cells, bodySlice(slice), -(i + 1))
  })
  const frontDepth = args.volume?.frontSlices?.length ?? 0
  args.overlays?.forEach((slice, i) => {
    mergeSlice(cells, slice, -(frontDepth + i + 1))
  })
  return cells
}

// Merge exposed faces only within one direction, plane and exact color.
// Constant face normals/colors make each rectangle the same surface as its
// unit quads; silhouettes, color boundaries and relief contacts stay intact.
export const voxelVolumeSoup = (
  args: VoxelVolumeArgs,
  options: VoxelVolumeBuildOptions,
): VoxelVertexSoup => {
  const soup: VoxelVertexSoup = { positions: [], normals: [], colors: [], indices: [] }
  const cells = buildVolumeCells(args, options.outlineColor)
  const { drawX, drawY, texel, frameFrontZ, shade } = options
  type Axis = 0 | 1 | 2
  const faces: {
    axis: Axis
    u: Axis
    v: Axis
    delta: number
    normal: [number, number, number]
    shade: number
    reverse: boolean
  }[] = [
    { axis: 2, u: 0, v: 1, delta: -1, normal: [0, 0, 1], shade: shade.front, reverse: true },
    { axis: 2, u: 0, v: 1, delta: 1, normal: [0, 0, -1], shade: shade.back, reverse: false },
    { axis: 1, u: 0, v: 2, delta: -1, normal: [0, 1, 0], shade: shade.top, reverse: false },
    { axis: 1, u: 0, v: 2, delta: 1, normal: [0, -1, 0], shade: shade.bottom, reverse: true },
    { axis: 0, u: 1, v: 2, delta: -1, normal: [-1, 0, 0], shade: shade.side, reverse: true },
    { axis: 0, u: 1, v: 2, delta: 1, normal: [1, 0, 0], shade: shade.side, reverse: false },
  ]
  const surfaces = faces.map((face) => ({
    ...face,
    planes: new Map<string, {
      plane: number
      color: [number, number, number]
      tiles: Map<number, [number, number]>
    }>(),
  }))
  for (const [key, color] of cells) {
    const position = decodeCell3(key)
    const colorKey = color.join(',')
    for (const face of surfaces) {
      if (cells.has(cellKey3(
        position[0] + (face.axis === 0 ? face.delta : 0),
        position[1] + (face.axis === 1 ? face.delta : 0),
        position[2] + (face.axis === 2 ? face.delta : 0),
      ))) continue
      const plane = position[face.axis] + (face.delta > 0 ? 1 : 0)
      const groupKey = `${plane}:${colorKey}`
      let group = face.planes.get(groupKey)
      if (!group) {
        group = { plane, color, tiles: new Map() }
        face.planes.set(groupKey, group)
      }
      const u = position[face.u]
      const v = position[face.v]
      group.tiles.set(cellKey(u, v), [u, v])
    }
  }
  for (const face of surfaces) {
    for (const { plane, color, tiles } of face.planes.values()) {
      for (const [key, [u, v]] of tiles) {
        let width = 1
        while (tiles.has(cellKey(u + width, v))) width += 1
        let height = 1
        while (true) {
          let fullRow = true
          for (let x = 0; x < width; x += 1) {
            if (!tiles.has(cellKey(u + x, v + height))) {
              fullRow = false
              break
            }
          }
          if (!fullRow) break
          height += 1
        }
        tiles.delete(key)
        for (let y = 0; y < height; y += 1)
          for (let x = 0; x < width; x += 1)
            tiles.delete(cellKey(u + x, v + y))
        const point = (a: number, b: number): [number, number, number] => {
          const position: [number, number, number] = [0, 0, 0]
          position[face.axis] = plane
          position[face.u] = a
          position[face.v] = b
          return [
            drawX + position[0] * texel,
            drawY - position[1] * texel,
            frameFrontZ - position[2] * texel,
          ]
        }
        const corners = [point(u, v), point(u + width, v), point(u + width, v + height), point(u, v + height)]
        if (face.reverse) corners.reverse()
        pushQuad(soup, corners, face.normal, color, face.shade)
      }
    }
  }
  return soup
}

export const buildVoxelVolumeGeometry = (
  args: VoxelVolumeArgs,
  options: VoxelVolumeBuildOptions,
): BufferGeometry => {
  const soup = voxelVolumeSoup(args, options)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(soup.positions), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(soup.normals), 3))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(soup.colors), 3))
  geometry.setIndex(soup.indices)
  return geometry
}

// Merges per-frame geometries into one buffer with an `aFrameIx` vertex
// tag: the instanced batch draws it once while a per-instance `aFrame`
// attribute collapses every triangle that does not belong to the
// instance's current frame (the frame's verts collapse to the origin —
// zero-area triangles never rasterize). That turns `spec × frames` batch
// fragmentation back into one batch per spec, at the price of ~3× vertex
// work on geometry that is only a few hundred verts.
export const mergeFrameGeometries = (
  frames: readonly BufferGeometry[],
): BufferGeometry => {
  let vertexTotal = 0
  let indexTotal = 0
  for (const geometry of frames) {
    vertexTotal += geometry.getAttribute('position').count
    indexTotal += geometry.getIndex()?.count ?? geometry.getAttribute('position').count
  }
  const positions = new Float32Array(vertexTotal * 3)
  const normals = new Float32Array(vertexTotal * 3)
  const colors = new Float32Array(vertexTotal * 3)
  const frameIx = new Float32Array(vertexTotal)
  const indices = new Uint32Array(indexTotal)
  let vertexBase = 0
  let indexBase = 0
  for (let f = 0; f < frames.length; f += 1) {
    const geometry = frames[f]
    if (!geometry) continue
    const position = geometry.getAttribute('position')
    const vertexCount = position.count
    positions.set(
      (position.array as Float32Array).subarray(0, vertexCount * 3),
      vertexBase * 3,
    )
    normals.set(
      (geometry.getAttribute('normal').array as Float32Array).subarray(0, vertexCount * 3),
      vertexBase * 3,
    )
    colors.set(
      (geometry.getAttribute('color').array as Float32Array).subarray(0, vertexCount * 3),
      vertexBase * 3,
    )
    frameIx.fill(f, vertexBase, vertexBase + vertexCount)
    const index = geometry.getIndex()
    if (index) {
      for (let i = 0; i < index.count; i += 1) {
        indices[indexBase + i] = vertexBase + index.getX(i)
      }
      indexBase += index.count
    } else {
      for (let v = 0; v < vertexCount; v += 1) {
        indices[indexBase + v] = vertexBase + v
      }
      indexBase += vertexCount
    }
    vertexBase += vertexCount
  }
  const merged = new BufferGeometry()
  merged.setAttribute('position', new BufferAttribute(positions, 3))
  merged.setAttribute('normal', new BufferAttribute(normals, 3))
  merged.setAttribute('color', new BufferAttribute(colors, 3))
  merged.setAttribute('aFrameIx', new BufferAttribute(frameIx, 1))
  merged.setIndex(new BufferAttribute(indices, 1))
  return merged
}

// Vertex-shader patch for geometries produced by mergeFrameGeometries:
// every vertex carries `aFrameIx` (which frame it belongs to); the batch's
// per-instance `aFrame` picks the current frame and all other verts
// collapse to the origin — degenerate triangles, never rasterized.
// Applies to the lit material AND the shadow depth material so both
// passes agree on the silhouette. Geometries without aFrameIx read the
// attribute as 0 and stay fully visible.
export const patchVoxelFrameSelect = (
  material: Material,
  cacheKey: string,
): void => {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aFrameIx;\nattribute float aFrame;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
\ttransformed *= 1.0 - step(0.5, abs(aFrameIx - aFrame));`,
      )
  }
  material.customProgramCacheKey = () => cacheKey
}

// Flat slab volume: identical slices stacked behind the frame plane — the
// fallback look for every sprite that does not author its own parts volume.
export const slabVolume = (frame: PixelFrame, backLayers: number): PixelVolume => ({
  backSlices: Array.from({ length: backLayers }, () => frame),
})

// Resolves one volume per padded animation frame: authored entries win,
// authored frames without a volume take the caller's fallback, wobble-
// derived frames reuse the base frame's volume shifted by the same offset.
export const spriteVolumes = (
  sprite: PixelSprite,
  fallback: (frame: PixelFrame) => PixelVolume,
): PixelVolume[] => {
  const frames = spriteFrames(sprite)
  const base = frames[0]
  if (!base) return []
  const cache = new Map<PixelFrame, PixelVolume>()
  const fallbackOnce = (frame: PixelFrame): PixelVolume => {
    let volume = cache.get(frame)
    if (!volume) {
      volume = fallback(frame)
      cache.set(frame, volume)
    }
    return volume
  }
  const baseVolume = sprite.volumes?.[0] ?? fallbackOnce(base)
  const authoredCount = sprite.frames.length
  return frames.map((frame, ix) => {
    const authored = sprite.volumes?.[ix]
    if (authored) return authored
    if (ix < authoredCount) return fallbackOnce(frame)
    const dy = wobbleShift(base, WOBBLE_PHASES[ix] ?? 0)
    return wobbleVolume(baseVolume, dy)
  })
}
