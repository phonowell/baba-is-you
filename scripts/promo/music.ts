// Chiptune bed for the 30s promo — synthesized PCM, no assets needed.
// 128 BPM, Am–F–C–G, kick/snare/hats/bass/arp + riser, chiptune square waves.
//   pnpm exec tsx scripts/promo/music.ts → tmp/promo/gen/music.wav
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { GEN } from './paths.js'

const SR = 44100
const BPM = 128
const BEAT = 60 / BPM
const BAR = BEAT * 4
const DUR = 30.0
const N = Math.floor(SR * DUR)
const L = new Float32Array(N)
const R = new Float32Array(N)

// chords (semitones from A): Am A C E, F F A C, C C E G, G G B D
const NOTE = (semi: number, oct = 0) => 220 * Math.pow(2, semi / 12 + oct)
const CHORDS = [
  [0, 3, 7], // Am (A C E)
  [-4, 0, 3], // F (F A C) — F= -4 rel A
  [3, 7, 10], // C (C E G)
  [-2, 2, 5], // G (G B D)
]
const BASS_ROOTS = [-12, -16, -9, -14] // A1 F1 C2 G1

const at = (sec: number) => Math.floor(sec * SR)

const osc = (
  type: 'square' | 'tri' | 'saw' | 'noise',
  f: (i: number) => number,
  amp: (i: number) => number,
  start: number,
  len: number,
  pan = 0,
) => {
  const s0 = at(start)
  const n = Math.floor(len * SR)
  let phase = Math.random() * 0 // deterministic
  for (let i = 0; i < n; i++) {
    const idx = s0 + i
    if (idx >= N) break
    const fr = f(i)
    phase += fr / SR
    if (phase > 1) phase -= 1
    let v = 0
    if (type === 'square') v = phase < 0.5 ? 1 : -1
    else if (type === 'tri') v = phase < 0.5 ? phase * 4 - 1 : 3 - phase * 4
    else if (type === 'saw') v = phase * 2 - 1
    else v = Math.random() * 2 - 1
    v *= amp(i)
    const pv = (pan + 1) / 2
    L[idx]! += v * (1 - pv * 0.6)
    R[idx]! += v * (0.4 + pv * 0.6)
  }
}

const envDecay = (atk: number, rel: number, peak: number) => (i: number) => {
  const s = i / SR
  if (s < atk) return (s / atk) * peak
  const r = (s - atk) / rel
  return r > 1 ? 0 : peak * Math.pow(1 - r, 2.2)
}

// ── drums ──
const kick = (t0: number, g = 1) =>
  osc('square', (i) => 150 * Math.pow(45 / 150, i / SR / 0.09), envDecay(0.001, 0.16, 0.95 * g), t0, 0.2)
const snare = (t0: number, g = 1) => {
  osc('noise', () => 0, envDecay(0.001, 0.13, 0.34 * g), t0, 0.15)
  osc('tri', () => 190, envDecay(0.001, 0.09, 0.25 * g), t0, 0.1)
}
const hat = (t0: number, open = false, g = 1) =>
  osc('noise', () => 0, envDecay(0.0005, open ? 0.09 : 0.03, 0.11 * g), t0, open ? 0.12 : 0.05)
const crash = (t0: number, g = 1) =>
  osc('noise', () => 0, envDecay(0.002, 0.7, 0.22 * g), t0, 0.8, 0.2)

// ── voices ──
const bass = (t0: number, semi: number, len: number, g = 1) =>
  osc('square', () => NOTE(semi, 0), envDecay(0.004, len * 0.9, 0.2 * g), t0, len)
const arpN = (t0: number, semi: number, g = 1, pan = 0) =>
  osc('square', () => NOTE(semi, 2), envDecay(0.003, 0.1, 0.085 * g), t0, 0.14, pan)
const leadN = (t0: number, semi: number, len: number, g = 1) =>
  osc('square', () => NOTE(semi, 1), envDecay(0.005, len * 0.8, 0.11 * g), t0, len, -0.15)
const riser = (t0: number, len: number) =>
  osc('noise', () => 0, (i) => {
    const s = i / SR / len
    return Math.min(1, s * 1.4) * 0.09
  }, t0, len)

// ── arrangement ──
// Bars 0..15 → 30s. Sections: intro bars 0-1 (cards), drop at bar ~1.4
const DROP = BAR * 2 // 3.75s — downbeat exactly as the first board lands
const OUTRO = BAR * 12 + BEAT * 3 // ~24s — end card

let bi = 0
for (let bt = 0; bt < DUR; bt += BEAT) {
  const bar = Math.floor(bt / BAR)
  const chord = CHORDS[bar % 4]!
  const root = BASS_ROOTS[bar % 4]!
  const inIntro = bt < DROP
  const inOutro = bt >= OUTRO

  // kick 4 on floor — softer in intro
  kick(bt, inIntro ? 0.4 : 1)
  if (!inIntro && !inOutro) {
    // snare on 2 & 4
    const beatInBar = Math.round((bt % BAR) / BEAT)
    if (beatInBar === 1 || beatInBar === 3) snare(bt)
  }
  // hats 8ths, offbeat accents
  hat(bt, false, inIntro ? 0.5 : 1)
  hat(bt + BEAT / 2, Math.round((bt % BAR) / BEAT) === 3, inIntro ? 0.4 : 0.9)
  // bass 8ths: root + octave bounce
  if (!inIntro) {
    bass(bt, root, BEAT * 0.5, inOutro ? 0.8 : 1)
    bass(bt + BEAT / 2, root + (Math.round((bt % BAR) / BEAT) % 2 ? 12 : 0), BEAT * 0.45, 0.8)
  }
  // arp 16ths: chord tones cycling up
  const arpGain = inIntro ? 0.6 : inOutro ? 1.15 : 0.9
  for (let s = 0; s < 4; s++) {
    const semi = chord[(bi + s) % 3]! + (s === 3 ? 12 : 0)
    arpN(bt + (s * BEAT) / 4, semi, arpGain, (s % 2 ? 0.25 : -0.25))
  }
  bi++
}

// lead melody on outro bars (feel-good fifth movement over chords)
const LEAD = [
  [OUTRO, 7], [OUTRO + BEAT, 10], [OUTRO + BEAT * 2, 12], [OUTRO + BEAT * 3, 10],
  [OUTRO + BAR, 7], [OUTRO + BAR + BEAT, 10], [OUTRO + BAR + BEAT * 2, 14], [OUTRO + BAR + BEAT * 3, 12],
  [OUTRO + BAR * 2, 15], [OUTRO + BAR * 2 + BEAT, 12], [OUTRO + BAR * 2 + BEAT * 2, 10], [OUTRO + BAR * 2 + BEAT * 3, 7],
]
for (const [t0, s] of LEAD) leadN(t0 as number, s as number, BEAT * 0.9)

// riser into the drop + crash
riser(DROP - 0.9, 0.9)
crash(DROP, 1)
// snare fill into outro
for (let i = 0; i < 4; i++) snare(OUTRO - BEAT + (i * BEAT) / 4, 0.5 + i * 0.15)
// final stab
kick(OUTRO + BAR * 3 + BEAT * 2, 1.1)
leadN(OUTRO + BAR * 3 + BEAT * 2, 12, BEAT * 1.4, 1.3)

// ── master: soft clip + fade out ──
for (let i = 0; i < N; i++) {
  const tsec = i / SR
  const fade = tsec > DUR - 0.7 ? (DUR - tsec) / 0.7 : 1
  L[i] = Math.tanh(L[i]! * 1.15) * 0.85 * fade
  R[i] = Math.tanh(R[i]! * 1.15) * 0.85 * fade
}

const wav = Buffer.alloc(44 + N * 4)
wav.write('RIFF', 0); wav.writeUInt32LE(36 + N * 4, 4); wav.write('WAVE', 8)
wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20)
wav.writeUInt16LE(2, 22); wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 4, 28)
wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36)
wav.writeUInt32LE(N * 4, 40)
for (let i = 0; i < N; i++) {
  wav.writeInt16LE(Math.max(-1, Math.min(1, L[i]!)) * 32767, 44 + i * 4)
  wav.writeInt16LE(Math.max(-1, Math.min(1, R[i]!)) * 32767, 44 + i * 4 + 2)
}
await mkdir(GEN, { recursive: true })
await writeFile(path.join(GEN, 'music.wav'), wav)
console.log('gen/music.wav', N / SR, 's')
