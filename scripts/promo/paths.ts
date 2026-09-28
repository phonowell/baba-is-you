// Shared paths for the promo pipeline. Sources live in scripts/promo/
// (tracked); everything generated lands under tmp/promo/ (gitignored).
import { copyFile, mkdir, readdir } from 'node:fs/promises'
import path from 'node:path'

export const PROMO_DIR = import.meta.dirname
export const ROOT = path.resolve(PROMO_DIR, '../..')
// tracked card/caption HTML sources
export const ASSETS = path.join(PROMO_DIR, 'assets')
// generated scratch area (gitignored /tmp)
export const OUT = path.join(ROOT, 'tmp', 'promo')
export const GEN = path.join(OUT, 'gen') // staged html + generated media
export const FRAMES = path.join(OUT, 'frames')
export const CLIPS = path.join(OUT, 'clips')
export const MARKERS = path.join(OUT, 'markers.json')

// Card pages reference sprite PNGs by bare filename — stage sources +
// generated media into one directory so a single static root serves all.
export const stageGen = async (): Promise<string> => {
  await mkdir(GEN, { recursive: true })
  for (const f of await readdir(ASSETS)) {
    if (f.endsWith('.html')) await copyFile(path.join(ASSETS, f), path.join(GEN, f))
  }
  return GEN
}
