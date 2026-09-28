// Promo capture: serve release-local + card pages, drive the game over CDP,
// record the whole session via Page.startScreencast. Emits JPEG frames +
// meta.jsonl (frame timestamps) + markers.json (clip windows) under out dir.
//
//   pnpm exec tsx scripts/promo/capture.ts scripts/promo/scenario.json
//
// scenario: { clips: [{ name, menuPos?, inputs?, preMs?, postMs?, card? }] }
// - menuPos: click li[data-level-index] to enter the campaign board
//   (menu positions come from menu-map.ts, not the campaign index)
// - inputs: replay-input codec string (u/d/l/r/w); each key waits for the
//   turn counter to advance (timeout = fallback so no-op moves don't stall)
// - card: navigate to /<card>.html instead (title cards)
//
// Caveats learned the hard way:
// - GAME_INPUT_COOLDOWN_MS=100 swallows keys — keep ≥170ms real spacing
// - frame ordering uses metadata.timestamp (presentation clock); recv time
//   arrives in bursts and must not drive durations

import { appendFileSync, writeFileSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  cleanup,
  launchBrowser,
  openPage,
  serveDir,
  sleep,
} from '../lib/browser.js'
import type { Cdp } from '../lib/browser.js'
import { FRAMES, H, MARKERS, OUT, ROOT, W, stageGen } from './paths.js'

const DIST = path.join(ROOT, 'release-local')

const KEYS: Record<string, [string, string, number]> = {
  u: ['ArrowUp', 'ArrowUp', 38],
  d: ['ArrowDown', 'ArrowDown', 40],
  l: ['ArrowLeft', 'ArrowLeft', 37],
  r: ['ArrowRight', 'ArrowRight', 39],
  w: [' ', 'Space', 32],
  z: ['z', 'KeyZ', 90],
  enter: ['Enter', 'Enter', 13],
}

type Clip = {
  name: string
  menuPos?: number
  inputs?: string
  preMs?: number
  postMs?: number
  card?: string
  cardWaitMs?: number
}

const scenario = JSON.parse(
  await readFile(process.argv[2]!, 'utf8'),
) as { menuMs?: number; clips: Clip[] }

await mkdir(FRAMES, { recursive: true })
// meta.jsonl is appended per frame — truncate or reruns read stale entries
writeFileSync(path.join(FRAMES, 'meta.jsonl'), '')

const server = await serveDir(DIST)
const http = (server.address() as { port: number }).port
// Card pages + staged sprite/caption media under one static root.
const cardsServer = await serveDir(await stageGen())
const cardsPort = (cardsServer.address() as { port: number }).port

const inst = await launchBrowser()
const markers: {
  clip: string
  t0: number
  t1: number
  kind: string
}[] = []
let frameIx = 0

const probe = (cdp: Cdp) =>
  cdp.eval<{
    mode: string
    levelIndex: number
    turn: number | null
    status: string | null
    ready: boolean
  }>('window.__babaProbe()')

try {
  const cdp = await openPage(
    inst.port,
    `http://127.0.0.1:${http}/baba-is-you.html`,
  )
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: W,
    height: H,
    deviceScaleFactor: 1,
    mobile: false,
  })
  const ok = await cdp.waitFor(
    'typeof window.__babaProbe === "function"',
    20000,
  )
  if (!ok) throw new Error('probe never mounted')

  // Screencast events bypass Cdp.send's pending map — attach a raw listener.
  const ws = (cdp as unknown as { ws: WebSocket }).ws
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(String(ev.data))
    if (m.method !== 'Page.screencastFrame') return
    const p = m.params as {
      sessionId: number
      data: string
      metadata?: { timestamp?: number }
    }
    const file = `f${String(frameIx++).padStart(5, '0')}.jpg`
    writeFileSync(path.join(FRAMES, file), Buffer.from(p.data, 'base64'))
    appendFileSync(
      path.join(FRAMES, 'meta.jsonl'),
      JSON.stringify({
        f: file,
        t: Date.now(),
        md: p.metadata?.timestamp ?? null,
      }) + '\n',
    )
    void cdp
      .send('Page.screencastFrameAck', { sessionId: p.sessionId })
      .catch(() => {})
  })
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 90,
    maxWidth: W,
    maxHeight: H,
    everyNthFrame: 1,
  })
  await sleep(300)

  const mark = (clip: string, t0: number, kind: string) =>
    markers.push({ clip, t0, t1: Date.now(), kind })

  // Linger on the menu first — the entrance stagger + grid are footage too.
  const tMenu = Date.now()
  await sleep(scenario.menuMs ?? 1600)
  mark('menu', tMenu, 'menu')

  for (const clip of scenario.clips) {
    const t0 = Date.now()
    if (clip.card) {
      await cdp.send('Page.navigate', {
        url: `http://127.0.0.1:${cardsPort}/${clip.card}.html`,
      })
      await sleep(clip.cardWaitMs ?? 2600)
      mark(clip.name, t0, 'card')
      continue
    }
    if (clip.menuPos === undefined) throw new Error(`clip ${clip.name}: no menuPos`)
    // Cards navigate away — restore the game page when probe is gone.
    const alive = await cdp
      .eval('typeof window.__babaProbe === "function"')
      .catch(() => false)
    if (!alive) {
      await cdp.send('Page.navigate', {
        url: `http://127.0.0.1:${http}/baba-is-you.html`,
      })
      await cdp.waitFor('typeof window.__babaProbe === "function"', 15000)
      await cdp.waitFor('window.__babaProbe().mode==="menu"', 10000)
      await sleep(700)
    }
    // back to menu if in game
    const st = await probe(cdp)
    if (st.mode === 'game') {
      await cdp.key('q', 'KeyQ', 81)
      await cdp.waitFor('window.__babaProbe().mode==="menu"', 5000)
      await sleep(400)
    }
    await cdp.eval(
      `document.querySelector('li[data-level-index="${clip.menuPos}"]').click()`,
    )
    await cdp.waitFor('window.__babaProbe().mode==="game"', 8000)
    markers.push({ clip: `${clip.name}:enter`, t0: Date.now(), t1: Date.now(), kind: 'pt' })
    await cdp.waitFor('window.__babaProbe().ready===true', 15000)
    await sleep(clip.preMs ?? 900)

    const before = await probe(cdp)
    markers.push({ clip: `${clip.name}:go`, t0: Date.now(), t1: Date.now(), kind: 'pt' })
    let turn = before.turn ?? 0
    let lastKeyAt = 0
    for (const code of clip.inputs ?? '') {
      const k = KEYS[code]
      if (!k) continue
      // GAME_INPUT_COOLDOWN_MS=100 — keep real spacing so no key is eaten
      const gap = 170 - (Date.now() - lastKeyAt)
      if (gap > 0) await sleep(gap)
      lastKeyAt = Date.now()
      await cdp.key(k[0], k[1], k[2])
      if ('udlrw'.includes(code)) {
        turn += 1
        // wait for the turn to land; timeout keeps pace on edge cases
        const tEnd = Date.now() + 600
        let last: { turn: number | null; status: string | null } | null = null
        while (Date.now() < tEnd) {
          const p = await probe(cdp)
          last = p
          if ((p.turn ?? 0) >= turn || p.status !== 'playing') break
          await sleep(30)
        }
        console.error(
          `    ${clip.name} '${code}' want>=${turn} got=${last?.turn} ${last?.status}`,
        )
        await sleep(70) // let the move tween finish visually
      } else {
        await sleep(160)
      }
    }
    markers.push({ clip: `${clip.name}:done`, t0: Date.now(), t1: Date.now(), kind: 'pt' })
    // hold on the outcome
    await cdp.waitFor('window.__babaProbe().status!=="playing"', 4000)
    markers.push({ clip: `${clip.name}:status`, t0: Date.now(), t1: Date.now(), kind: 'pt' })
    await sleep(clip.postMs ?? 1200)
    mark(clip.name, t0, 'game')
    const done = await probe(cdp)
    console.log(
      `clip ${clip.name}: status=${done.status} level=${done.levelIndex} dur=${Date.now() - t0}ms`,
    )
  }

  await cdp.send('Page.stopScreencast').catch(() => {})
  await sleep(400)
  cdp.close()
} finally {
  await mkdir(OUT, { recursive: true })
  await writeFile(MARKERS, JSON.stringify(markers, null, 1))
  await cleanup(inst, server)
  await cleanup(inst, cardsServer)
}
console.log(`frames=${frameIx}`)
