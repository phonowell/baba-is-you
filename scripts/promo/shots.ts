// Render caption PNGs with transparency: gen/caption.html?t=<html> per entry
// of captions.json → gen/cap-<name>.png (alpha via default-background override;
// this ffmpeg build has no drawtext/libass so overlays go through PNGs).
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  cleanup,
  launchBrowser,
  openPage,
  serveDir,
  sleep,
} from '../lib/browser.js'
import { DSF, GEN, PROMO_DIR, stageGen } from './paths.js'

const captions: Record<string, string> = JSON.parse(
  await readFile(path.join(PROMO_DIR, 'captions.json'), 'utf8'),
)

const server = await serveDir(await stageGen())
const port = (server.address() as { port: number }).port
const inst = await launchBrowser()
try {
  for (const [name, html] of Object.entries(captions)) {
    const cdp = await openPage(
      inst.port,
      `http://127.0.0.1:${port}/caption.html?t=${encodeURIComponent(html)}`,
    )
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280, height: 720, deviceScaleFactor: DSF, mobile: false,
    })
    await cdp.send('Emulation.setDefaultBackgroundColorOverride', {
      color: { r: 0, g: 0, b: 0, a: 0 },
    })
    await sleep(450)
    const r = await cdp.send<{ data: string }>('Page.captureScreenshot', {
      format: 'png',
    })
    await writeFile(
      path.join(GEN, `cap-${name}.png`),
      Buffer.from(r.data, 'base64'),
    )
    console.log(`cap-${name}.png ✓`)
    cdp.close()
  }
} finally {
  await cleanup(inst, server)
}
