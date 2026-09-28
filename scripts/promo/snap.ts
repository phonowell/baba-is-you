// Quick peek: screenshot gen/<name>.html after a delay → gen/peek-<name>.png
//   WAIT=3400 pnpm exec tsx scripts/promo/snap.ts card-a card-b
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  cleanup,
  launchBrowser,
  openPage,
  serveDir,
  sleep,
} from '../lib/browser.js'
import { DSF, GEN, stageGen } from './paths.js'

const server = await serveDir(await stageGen())
const port = (server.address() as { port: number }).port
const inst = await launchBrowser()
try {
  for (const name of process.argv.slice(2)) {
    const cdp = await openPage(inst.port, `http://127.0.0.1:${port}/${name}.html`)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280, height: 720, deviceScaleFactor: DSF, mobile: false,
    })
    await sleep(Number(process.env.WAIT ?? 3200))
    const r = await cdp.send<{ data: string }>('Page.captureScreenshot', { format: 'png' })
    await writeFile(path.join(GEN, `peek-${name}.png`), Buffer.from(r.data, 'base64'))
    console.log(`gen/peek-${name}.png ✓`)
    cdp.close()
  }
} finally {
  await cleanup(inst, server)
}
