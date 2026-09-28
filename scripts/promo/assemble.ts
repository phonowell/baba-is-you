// Assemble promo.mp4 from screencast frames + card frame dumps + markers.
// Every segment is normalized to an exact target duration by scaling the
// real per-frame gaps; fps=30 CFR + tpad/trim makes the total exact.
//
//   pnpm exec tsx scripts/promo/assemble.ts [--skip-segs]
//
// Reads tmp/promo/{frames,clips,markers.json} + tmp/promo/gen (cap-*.png,
// music.wav). Writes tmp/promo/baba-is-you-promo.mp4.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { CLIPS, FRAMES, GEN, H, MARKERS, OUT, W } from './paths.js'

const ASSETS = GEN
mkdirSync(CLIPS, { recursive: true })

// ── screencast frames (game footage) ──
type MF = { f: string; t: number; md: number }
const metaRaw = readFileSync(path.join(FRAMES, 'meta.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l) as { f: string; t: number; md: number | null })
const meta: MF[] = []
for (const m of metaRaw) {
  if (m.md === null) continue
  if (meta.length && m.md <= meta[meta.length - 1]!.md) continue
  meta.push({ f: m.f, t: m.t, md: m.md })
}
const markers = JSON.parse(
  readFileSync(MARKERS, 'utf8'),
) as { clip: string; t0: number; t1: number; kind: string }[]
const pt = (name: string) => markers.find((m) => m.clip === name)?.t0

const idxRecv = (ts: number) => {
  let lo = 0
  for (let i = 0; i < meta.length; i++) if (meta[i]!.t <= ts) lo = i
  return lo
}

// ── emit concat list; frames+relative times in seconds ──
const emitList = (
  name: string,
  items: { path: string; dt: number }[],
  targetDur: number,
): string => {
  if (!items.length) throw new Error(`${name}: no frames`)
  let sum = items.reduce((a, b) => a + b.dt, 0)
  if (sum <= 0) sum = 1
  const k = targetDur / sum
  const lines: string[] = []
  for (const it of items) {
    lines.push(
      `file '${it.path}'`,
      `duration ${Math.max(it.dt * k, 0.01).toFixed(4)}`,
    )
  }
  lines.push(`file '${items[items.length - 1]!.path}'`)
  const list = path.join(CLIPS, `${name}.txt`)
  writeFileSync(list, lines.join('\n'))
  return list
}

// game window → items
const gameItems = (fromMs: number, toMs: number) => {
  const i0 = idxRecv(fromMs)
  let i1 = idxRecv(toMs)
  if (i1 < i0) i1 = i0
  const out: { path: string; dt: number }[] = []
  for (let i = i0; i <= i1; i++) {
    const next = meta[i + 1]?.md ?? meta[i]!.md + 0.05
    out.push({
      path: path.join(FRAMES, meta[i]!.f),
      dt: Math.min(Math.max(next - meta[i]!.md, 0.008), 1.2),
    })
  }
  return out
}

// card dir → items (crop window in capture-relative ms)
const cardItems = (card: string, fromRel: number, toRel: number) => {
  const dir = path.join(CLIPS, `card-${card}`)
  const cm = JSON.parse(readFileSync(path.join(dir, 'meta.json'), 'utf8')) as {
    times: number[]
  }
  const out: { path: string; dt: number }[] = []
  cm.times.forEach((t, i) => {
    if (t < fromRel || t > toRel) return
    const next = cm.times[i + 1] ?? t + 50
    out.push({
      path: path.join(dir, `${String(i).padStart(4, '0')}.jpg`),
      dt: Math.max((next - t) / 1000, 0.02),
    })
  })
  return out
}

const ffmpeg = (args: string[]) =>
  execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], {
    stdio: ['ignore', 'inherit', 'inherit'],
  })

// ── timeline plan (target seconds each) ──
const plan: { name: string; items: { path: string; dt: number }[]; dur: number }[] = [
  { name: 's1-cardA', items: cardItems('card-a', 150, 3100), dur: 2.5 },
  {
    name: 's2-menu',
    items: gameItems(pt('lvl000:enter')! - 1250, pt('lvl000:enter')! + 250),
    dur: 1.05,
  },
  {
    name: 's3-lvl000',
    items: gameItems(pt('lvl000:enter')! + 200, pt('lvl000:status')! + 800),
    dur: 3.4,
  },
  {
    name: 's4-lvl001',
    items: gameItems(pt('lvl001:go')! - 350, pt('lvl001:status')! + 600),
    dur: 4.6,
  },
  {
    name: 's5-lvl066',
    items: gameItems(pt('lvl066:go')! - 350, pt('lvl066:status')! + 600),
    dur: 3.8,
  },
  {
    name: 's6-lvl010',
    items: gameItems(pt('lvl010:go')! - 350, pt('lvl010:status')! + 600),
    dur: 3.8,
  },
  {
    name: 's7-m1',
    items: gameItems(pt('m1:go')! - 550, pt('m1:status')! + 400),
    dur: 1.5,
  },
  {
    name: 's8-m2',
    items: gameItems(pt('m2:go')! - 550, pt('m2:status')! + 400),
    dur: 1.5,
  },
  {
    name: 's9-m3',
    items: gameItems(pt('m3:go')! - 550, pt('m3:status')! + 400),
    dur: 1.4,
  },
  { name: 's10-cardB', items: cardItems('card-b', 250, 4400), dur: 6.0 },
]

const skipSegs = process.argv.includes('--skip-segs')
const segFiles: string[] = []
for (const seg of plan) {
  const out = path.join(CLIPS, `${seg.name}.mp4`)
  if (skipSegs && existsSync(out)) {
    segFiles.push(out)
    continue
  }
  const list = emitList(seg.name, seg.items, seg.dur)
  ffmpeg([
    '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', `fps=30,scale=${W}:${H}:flags=lanczos,setsar=1,format=yuv420p,tpad=stop=${seg.dur}:stop_mode=clone,trim=duration=${seg.dur}`,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', out,
  ])
  segFiles.push(out)
  console.log(seg.name, '→', seg.dur)
}

const concatAll = path.join(CLIPS, 'all.txt')
writeFileSync(concatAll, segFiles.map((f) => `file '${f}'`).join('\n'))
const body = path.join(CLIPS, 'body.mp4')
ffmpeg(['-f', 'concat', '-safe', '0', '-i', concatAll, '-c', 'copy', body])

const durs = plan.map((p) => p.dur)
const starts: number[] = []
let acc = 0
for (const d of durs) { starts.push(acc); acc += d }
console.log('timeline', starts.map((s) => s.toFixed(2)).join(' '), 'total', acc.toFixed(2))

// captions: [file, segIx, offsetAfterStart, endBeforeEnd|absolute]
const caps: { f: string; s: number; e: number }[] = [
  { f: 'cap-c1.png', s: starts[2]! + 0.4, e: starts[2]! + durs[2]! - 0.3 },
  { f: 'cap-c2.png', s: starts[3]! + 0.4, e: starts[3]! + durs[3]! - 0.5 },
  { f: 'cap-c3.png', s: starts[4]! + 0.4, e: starts[4]! + durs[4]! - 0.5 },
  { f: 'cap-c4.png', s: starts[5]! + 0.4, e: starts[5]! + durs[5]! - 0.5 },
  { f: 'cap-c5.png', s: starts[6]! + 0.15, e: starts[9]! - 0.1 },
]

const inputs = ['-i', body]
// still PNGs need -loop to have a timeline for fade/overlay-enable gating
caps.forEach((c) =>
  inputs.push('-loop', '1', '-framerate', '30', '-i', path.join(ASSETS, c.f)),
)
let fc = ''
let prevV = '[0:v]'
caps.forEach((c, i) => {
  fc += `[${i + 1}:v]format=rgba,fade=t=in:st=${c.s.toFixed(2)}:d=0.15:alpha=1,fade=t=out:st=${(c.e - 0.15).toFixed(2)}:d=0.15:alpha=1[c${i}];`
  fc += `${prevV}[c${i}]overlay=0:0:enable='between(t,${c.s.toFixed(2)},${c.e.toFixed(2)})'[w${i}];`
  prevV = `[w${i}]`
})
// pad tail so video reaches the 30s music bed, then -t 30 cuts both cleanly
fc += `${prevV}format=yuv420p,tpad=stop=1:stop_mode=clone[vout]`

const final = path.join(OUT, 'baba-is-you-promo.mp4')
ffmpeg([
  ...inputs,
  '-i', path.join(ASSETS, 'music.wav'),
  '-filter_complex', fc,
  '-map', '[vout]', '-map', `${caps.length + 1}:a`,
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '17',
  '-c:a', 'aac', '-b:a', '160k', '-t', '30', final,
])
console.log('✓', final, existsSync(final))
