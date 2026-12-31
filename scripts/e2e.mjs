/**
 * Browser checks against the production build in dist/, served with the headers from
 * render.yaml. Needs Google Chrome. Run `npm run build` first.
 *
 *   npm run e2e                     about 20 s
 *   npm run e2e -- --telemetry      keeps the camera on for 75 s. MediaPipe posts usage statistics
 *                                   after 60 s; without our policy this check catches it doing so
 *   npm run e2e -- --clip face.mp4  also expects a reading from a real video of a still face
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const clip = args.includes('--clip') ? resolve(args[args.indexOf('--clip') + 1]) : null
if (!existsSync('dist/index.html')) throw new Error('Run `npm run build` first.')

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const policy = readFileSync('render.yaml', 'utf8').match(/Content-Security-Policy\s+value: "([^"]+)"/)[1]
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^[\\/]+/, '') || 'index.html'
  const file = join('dist', path)
  if (path.startsWith('..') || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Content-Security-Policy': policy, 'Permissions-Policy': 'camera=(self), microphone=()' })
  createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const URL_ = `http://127.0.0.1:${server.address().port}/`

let failures = 0
function check(name, ok, detail = '') {
  if (!ok) failures++
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

/** Opens a page and records uncaught errors and any request that leaves our origin. */
async function open(browser, hash = '', options = {}) {
  const context = await browser.newContext(options)
  const page = await context.newPage()
  const seen = { errors: [], outside: [] }
  page.on('pageerror', (e) => seen.errors.push(e.message))
  context.on('request', (r) => {
    if (!r.url().startsWith(URL_) && !/^(blob|data):/.test(r.url())) seen.outside.push(r.url())
  })
  page.on('console', (m) => {
    if (/Content Security Policy/.test(m.text())) seen.errors.push(m.text())
  })
  await page.goto(URL_ + hash)
  return { page, seen, close: () => context.close() }
}
const state = (page) => page.locator('.readout').getAttribute('data-state')
const RELEASED = '[data-state=released]'

const plain = await chromium.launch({ channel: 'chrome' })
const fake = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })

async function layout() {
  for (const width of [360, 768, 1440]) {
    for (const hash of ['#/', '#/lab', '#/method']) {
      const { page, seen, close } = await open(plain, hash, { viewport: { width, height: 900 } })
      await page.waitForTimeout(300)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      check(`${hash} fits at ${width}px without errors`, overflow <= 0 && !seen.errors.length, [...seen.errors, overflow > 0 ? `${overflow}px overflow` : ''].join(' '))
      await close()
    }
  }
}

async function lab() {
  const { page, close } = await open(plain, '#/lab')
  const failing = () => page.locator('.rail .fail').evaluateAll((all) => all.map((e) => e.dataset.check))
  await page.waitForSelector(RELEASED)
  check('Lab: good conditions release 72 BPM', /^7[123]/.test(await page.locator('.figure').innerText()))
  for (const [name, blame] of [['Photograph', null], ['Flashing screen', 'control'], ['Moving head', 'motion']]) {
    await page.getByRole('button', { name }).click()
    await page.waitForTimeout(600)
    const failed = await failing()
    check(`Lab: ${name.toLowerCase()} is withheld`, (await state(page)) === 'withheld' && (!blame || failed.includes(blame)), failed.join(', '))
  }
  await close()
}

async function cameraProblems() {
  const denied = await open(plain, '', { permissions: [] })
  await denied.page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'))
  })
  await denied.page.getByText('Start camera').click()
  check('Blocked camera is explained', /permission is blocked/.test(await denied.page.locator('[role=alert]').innerText()))
  check('...and can be retried', await denied.page.getByRole('button', { name: 'Try again' }).isEnabled())
  await denied.close()

  const bad = await open(plain)
  await bad.page.setInputFiles('input[type=file]', { name: 'x.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video') })
  check('Unreadable video file is explained', /can.t be played/.test(await bad.page.locator('[role=alert]').innerText({ timeout: 20000 })))
  await bad.close()
}

async function camera() {
  const { page, seen, close } = await open(fake, '', { permissions: ['camera'] })
  await page.getByText('Start camera').click()
  await page.waitForSelector('.readout:not([data-state=starting])', { timeout: 40000 })
  await page.waitForTimeout(3000)
  check('Camera without a face says so and shows no number', (await state(page)) === 'no-face' && !(await page.locator(RELEASED).count()))
  if (args.includes('--telemetry')) await page.waitForTimeout(75000)
  check('No request left our origin', !seen.outside.length, seen.outside.join(' '))
  check('No uncaught errors', !seen.errors.length, seen.errors.join(' '))
  await page.getByRole('button', { name: 'Stop' }).click()
  const live = await page.evaluate(() => document.querySelector('video').srcObject)
  check('Stop releases the camera', live === null)
  await close()
}

async function realClip() {
  const { page, close } = await open(plain)
  await page.setInputFiles('input[type=file]', clip)
  await page.waitForSelector(RELEASED, { timeout: 60000 }).catch(() => {})
  const ok = await page.locator(RELEASED).count()
  check('Real clip releases a reading', ok, ok ? (await page.locator('.figure').innerText()).replace(/\s+/g, ' ') : await state(page).catch(() => 'no result'))
  await close()
}

const jobs = [layout, lab, cameraProblems, camera, ...(clip ? [realClip] : [])]
for (const r of await Promise.allSettled(jobs.map((j) => j()))) if (r.status === 'rejected') check('job completed', false, String(r.reason).split('\n')[0])
await Promise.all([plain.close(), fake.close()])
server.close()
console.log(failures ? `\n${failures} failed` : '\nAll browser checks passed')
process.exit(failures ? 1 : 0)
