// Poll-capture a card page into a frame sequence:
// tmp/promo/clips/card-<name>/NNNN.jpg + meta.json {t:[ms,...]}.
// Cards go through screenshot polling instead of the session screencast —
// the last Page.navigate of a screencast run stops producing frames.
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  cleanup,
  launchBrowser,
  openPage,
  serveDir,
  sleep,
} from '../lib/browser.js'
import { CLIPS, DSF, stageGen } from './paths.js'

// args: <cardName> <captureMs> [preDelayMs]
const [card, msArg, preArg] = process.argv.slice(2)
const captureMs = Number(msArg ?? 3000)
const preDelay = Number(preArg ?? 0)

const out = path.join(CLIPS, `card-${card}`)
await mkdir(out, { recursive: true })

const server = await serveDir(await stageGen())
const port = (server.address() as { port: number }).port
const inst = await launchBrowser()
try {
  const cdp = await openPage(inst.port, `http://127.0.0.1:${port}/${card}.html`)
  // cards are authored at 1280x720 CSS — dsf rasterizes to W x H
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280, height: 720, deviceScaleFactor: DSF, mobile: false,
  })
  if (preDelay) await sleep(preDelay)
  const t0 = Date.now()
  const times: number[] = []
  let i = 0
  while (Date.now() - t0 < captureMs) {
    const t = Date.now() - t0
    const r = await cdp.send<{ data: string }>('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 85,
    })
    await writeFile(
      path.join(out, `${String(i++).padStart(4, '0')}.jpg`),
      Buffer.from(r.data, 'base64'),
    )
    times.push(t)
  }
  await writeFile(
    path.join(out, 'meta.json'),
    JSON.stringify({ card, times }),
  )
  console.log(`${card}: ${i} frames over ${Date.now() - t0}ms`)
  cdp.close()
} finally {
  await cleanup(inst, server)
}
