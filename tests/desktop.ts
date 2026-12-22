import { _electron as electron, type ElectronApplication } from 'playwright-core'
import { createServer } from 'node:http'
import sharp from 'sharp'
import { mkdir, readdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { strict as assert } from 'node:assert'
import { respond } from './provider'
const tmp = await mkdtemp(join(tmpdir(), 'ClaudeBase UI '))
const user = join(tmp, 'ui'),
  cwd = join(tmp, 'Orbit'),
  second = join(tmp, 'Atlas'),
  cfg = join(tmp, 'cfg')
for (const p of [user, cwd, second, cfg]) await mkdir(p)
execFileSync('git', ['init', '-q', '-b', 'main'], { cwd, windowsHide: true })
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([k, v]) =>
      v && !/^(ANTHROPIC|CLAUDE|VILAO|AWS|GOOGLE|AZURE|ELECTRON)|PROXY$|_TOKEN$|_KEY$|SECRET/i.test(k),
  ),
) as Record<string, string>
let write: string | undefined = join(cwd, 'hello.txt'),
  hold = false,
  waiting = false,
  restored = false
const image = await sharp('src/mark.svg').png().toBuffer()
let received = 0
const server = createServer(async (req, res) => {
  if (!req.url?.startsWith('/v1/messages')) {
    res.writeHead(404).end()
    return
  }
  let body = ''
  for await (const chunk of req) body += chunk
  const payload = JSON.parse(body)
  if (!payload.stream) {
    res.writeHead(400).end()
    return
  }
  if (write)
    received = payload.messages
      .flatMap((m: any) => m.content)
      .filter((b: any) => b.type === 'image' && b.source.data === image.toString('base64')).length
  if (hold) {
    waiting = true
    return
  }
  if (body.includes('second-turn') && body.includes('first-turn')) restored = true
  respond(res, write)
  write = undefined
})
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
const addr = server.address()
assert(addr && typeof addr !== 'string')
Object.assign(env, {
  CLAUDE_CONFIG_DIR: cfg,
  ANTHROPIC_BASE_URL: 'http://127.0.0.1:' + addr.port,
  ANTHROPIC_API_KEY: 'local-fixture',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  DISABLE_AUTOUPDATER: '1',
  DISABLE_TELEMETRY: '1',
  NO_PROXY: '127.0.0.1',
})
const exe = process.argv[2] ? resolve(process.argv[2]) : resolve('node_modules/electron/dist/electron.exe')
let app: ElectronApplication | undefined
const issues: string[] = []
async function launch() {
  const t = performance.now()
  app = await electron.launch({
    executablePath: exe,
    args: [...(process.argv[2] ? [] : ['.']), '--user-data-dir=' + user],
    env,
    timeout: 20000,
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(25000)
  w.on('pageerror', (e) => {
    issues.push(e.message)
    console.log(e.message)
  })
  w.on('console', (msg) => {
    if (msg.type() === 'error') console.log(msg.text().slice(0, 500))
  })
  await w.locator('aside').waitFor()
  console.log('shell ms', Math.round(performance.now() - t))
  console.log(
    'Electron working set MiB (sum)',
    await app.evaluate(({ app }) =>
      Math.round(app.getAppMetrics().reduce((s, p) => s + p.memory.workingSetSize, 0) / 1024),
    ),
  )
  return w
}
await mkdir('.test', { recursive: true })
try {
  let w = await launch()
  await w
    .locator('.connected small')
    .filter({ hasText: /\d+\.\d+\.\d+/ })
    .waitFor()
  await w.screenshot({ path: '.test/start.png' })
  await app!.evaluate(
    async ({ dialog }, paths) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [paths.shift()!] })
      dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
    },
    [cwd, second],
  )
  await w.getByText('Open folder', { exact: true }).first().click()
  await w.locator('textarea').waitFor()
  await w.screenshot({ path: '.test/home.png' })
  await w.locator('input[type=file]').setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer: image },
    { name: 'two.png', mimeType: 'image/png', buffer: image },
  ])
  await w.locator('.thumb').nth(1).waitFor()
  await w.locator('.thumb').first().click()
  await w.locator('.preview').waitFor()
  await w.locator('[role=dialog]').getByText('Remove image').click()
  await w.locator('textarea').evaluate((node, data) => {
    for (const type of ['paste', 'drop']) {
      const dt = new DataTransfer()
      dt.items.add(new File([Uint8Array.from(data)], type + '.png', { type: 'image/png' }))
      node.dispatchEvent(
        type === 'paste'
          ? new ClipboardEvent(type, { clipboardData: dt, bubbles: true, cancelable: true })
          : new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }),
      )
    }
  }, Array.from(image))
  await w.locator('.thumb').nth(2).waitFor()
  await w.screenshot({ path: '.test/photos.png' })
  assert.equal((await readdir(join(user, 'temporary-images'))).length, 3)
  await w.locator('textarea').fill('first-turn · Hello from 東京')
  await w.locator('textarea').press('Enter')
  await w.getByText('Allow once').waitFor()
  await w.screenshot({ path: '.test/approval.png' })
  assert.equal(received, 3)
  assert.equal((await readdir(join(user, 'temporary-images'))).length, 3)
  await w.getByText('Allow once').click()
  await w.locator('.usage').filter({ hasText: 'Complete' }).waitFor()
  assert.equal((await readdir(join(user, 'temporary-images'))).length, 0)
  assert.equal(await readFile(join(cwd, 'hello.txt'), 'utf8'), 'Hello 東京')
  await w.locator('.changes').click()
  await w.locator('.review .paths').getByText('hello.txt', { exact: true }).click()
  await w.locator('.review .add').filter({ hasText: 'Hello 東京' }).waitFor()
  await w.screenshot({ path: '.test/chat.png' })
  await w.getByTitle('Rename session').click()
  await w.locator('[name=title]').fill('First conversation')
  await w.getByText('Save', { exact: true }).click()
  await w.locator('nav').getByText('First conversation').waitFor()
  await w.getByTitle('Open project', { exact: true }).click()
  await w.locator('.bar').getByText('Atlas').waitFor()
  await w.locator('.roots').getByText('Orbit').click()
  await w.locator('.bar').getByText('Orbit').waitFor()
  await app!.close()
  w = await launch()
  await w
    .locator('.prose')
    .getByText(/Fixture response/)
    .first()
    .waitFor()
  await w.locator('textarea').fill('second-turn')
  await w.locator('textarea').press('Enter')
  await w.locator('.usage').filter({ hasText: 'Complete' }).waitFor()
  assert(restored)
  await w.locator('#search').fill('first-turn')
  await w.locator('nav').getByText('First conversation').waitFor()
  hold = true
  await w.locator('textarea').fill('interrupt me')
  await w.locator('textarea').press('Enter')
  for (let i = 0; i < 200 && !waiting; i++) await new Promise((r) => setTimeout(r, 50))
  assert(waiting)
  await w.getByTitle('Stop turn (Esc)').click()
  await w.getByText(/Turn interrupted/).waitFor()
  await w.locator('aside .new').click()
  await w.locator('aside footer button').first().click()
  await w.getByText('light', { exact: true }).click()
  await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(880, 650))
  await w.locator('.app.light').waitFor()
  await w.waitForTimeout(250)
  await w.screenshot({ path: '.test/light.png' })
  assert.deepEqual(issues, [])
  const meta = await readFile(join(user, 'preferences.json'), 'utf8')
  assert(
    !meta.includes('first-turn') &&
      !meta.includes('local-fixture') &&
      !meta.includes(image.toString('base64')),
  )
  console.log('PASS desktop with isolated local provider', exe)
} catch (e) {
  const w = app?.windows()[0]
  if (w) {
    console.log((await w.locator('body').innerText()).slice(-1200))
    await w.screenshot({ path: '.test/error.png' })
  }
  throw e
} finally {
  await app?.close().catch(() => {})
  server.closeAllConnections()
  server.close()
  await rm(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 })
}
