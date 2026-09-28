// Render game pixel sprites to PNG (RGBA raw → ffmpeg) into gen/ so card
// pages can use the authentic art.   pnpm exec tsx scripts/promo/sprite-png.ts baba flag …
import { mkdir, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { PIXEL_SPRITES } from '../../src/web/pixel-sprites/index.js'
import { GEN } from './paths.js'

const OUT = GEN
await mkdir(OUT, { recursive: true })

for (const name of process.argv.slice(2)) {
  const sprite = PIXEL_SPRITES[name]
  if (!sprite) {
    console.error(`no sprite ${name}`)
    continue
  }
  const frame = sprite.frames[0]!
  const w = 24
  const h = frame.length
  const buf = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++) {
    const row = frame[y]!
    for (let x = 0; x < w; x++) {
      const ch = row[x] ?? '.'
      const o = (y * w + x) * 4
      if (ch === '.') continue
      const hex = sprite.palette[ch] ?? '#ff00ff'
      buf[o] = parseInt(hex.slice(1, 3), 16)
      buf[o + 1] = parseInt(hex.slice(3, 5), 16)
      buf[o + 2] = parseInt(hex.slice(5, 7), 16)
      buf[o + 3] = 255
    }
  }
  const raw = path.join(OUT, `${name}.rgba`)
  await writeFile(raw, buf)
  execFileSync('ffmpeg', [
    '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`,
    '-i', raw, '-vf', 'scale=480:480:flags=neighbor', '-frames:v', '1',
    path.join(OUT, `${name}.png`),
  ], { stdio: 'ignore' })
  console.log(`${name} ✓`)
}
