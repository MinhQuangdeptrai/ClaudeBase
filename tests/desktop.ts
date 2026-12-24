import { _electron as electron, type ElectronApplication } from 'playwright-core'
import { createServer } from 'node:http'
import sharp from 'sharp'
import { writeFile, mkdir, readdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { existsSync } from 'node:fs'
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
let modelRequests = 0
let reject = false,
  quoted = false
let retry = false
const server = createServer(async (req, res) => {
  if (req.url === '/retry' && !retry) {
    res.destroy()
    return
  }
  if (req.url === '/preview' || req.url === '/retry') {
    res.writeHead(200, { 'Content-Type': 'text/html' })
    res.end('<title>Isolated preview</title><h1>Local preview</h1>')
    return
  }
  if (!req.url?.startsWith('/v1/messages')) {
    res.writeHead(404).end()
    return
  }
  let body = ''
  modelRequests++
  for await (const chunk of req) body += chunk
  const payload = JSON.parse(body)
  if (body.includes('second-turn')) {
    const submitted = payload.messages
      .filter((m: any) => m.role === 'user')
      .map((m: any) => JSON.stringify(m))
      .find((s: string) => s.includes('second-turn'))

    quoted ||= !!submitted?.includes('> Ready\\n\\nsecond-turn')
  }
  if (!payload.stream) {
    res.writeHead(400).end()
    return
  }
  if (write)
    console.log(
      'Workflow tool offered by CLI',
      payload.tools?.some((t: any) => t.name === 'Workflow'),
    )
  if (write)
    received = payload.messages
      .flatMap((m: any) => m.content)
      .filter((b: any) => b.type === 'image' && b.source.data === image.toString('base64')).length
  if (reject) {
    res.writeHead(401, { 'content-type': 'application/json' }).end(
      JSON.stringify({
        type: 'error',
        error: { type: 'authentication_error', message: 'Rejected by local fixture' },
      }),
    )
    return
  }
  if (hold) {
    waiting = true
    return
  }
  if (body.includes('second-turn') && body.includes('first-turn')) restored = true
  const rich =
    'Fixture response ✓ · $x^2+1$ · \x60sample\x60\n\n| File | State |\n|:--|:--|\n| hello.txt:1 | **Ready** |\n\n' +
    '[Preview](http://127.0.0.1:' +
    (server.address() as any).port +
    '/preview)\n\n' +
    '\x60\x60\x60js\nconst value = 1\nlet result = value\n\x60\x60\x60\n\n<script>window.pwn=1</script>'
  if (!write && body.includes('first-turn') && !body.includes('second-turn'))
    await new Promise((r) => setTimeout(r, 1200))
  respond(res, write, rich)
  write = undefined
})
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
const addr = server.address()
assert(addr && typeof addr !== 'string')
Object.assign(env, {
  CLAUDE_CONFIG_DIR: cfg,
  CLAUDE_CODE_MAX_RETRIES: '0',
  ANTHROPIC_BASE_URL: 'http://127.0.0.1:' + addr.port,
  ANTHROPIC_API_KEY: 'local-fixture',
  ANTHROPIC_DEFAULT_SONNET_MODEL: 'claude-sonnet-4-6',
  ANTHROPIC_DEFAULT_SONNET_MODEL_SUPPORTED_CAPABILITIES: 'effort,xhigh_effort',
  ANTHROPIC_DEFAULT_OPUS_MODEL: 'claude-opus-4-8',
  ANTHROPIC_DEFAULT_OPUS_MODEL_SUPPORTED_CAPABILITIES: 'effort,xhigh_effort',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  DISABLE_AUTOUPDATER: '1',
  DISABLE_TELEMETRY: '1',
  NO_PROXY: '127.0.0.1',
})
const exe = process.argv[2] ? resolve(process.argv[2]) : resolve('node_modules/electron/dist/electron.exe')
if (process.env.CLAUDEBASE_NO_BUDDY === '1') env.LOCALAPPDATA = tmp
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
  const box = await w.locator('.compose').boundingBox()
  assert(box && box.height >= 88 && box.height <= 110)
  await w.locator('textarea').fill('line\n'.repeat(9))
  assert(
    await w.locator('textarea').evaluate((el) => el.scrollHeight > el.clientHeight && el.clientHeight <= 136),
  )
  await w.locator('textarea').fill('')
  await w.locator('.dangerMode').waitFor()
  await w.getByTitle('Permission mode').click()
  await w.locator('.option').filter({ hasText: 'Plan mode' }).click()
  assert.equal(await w.locator('.dangerMode').count(), 0)
  await w.locator('aside .new').click()
  await w.locator('.dangerMode').waitFor()
  const guard = await w.evaluate(async (cwd) => {
    try {
      await window.base.run({
        cwd,
        id: crypto.randomUUID(),
        resume: true,
        background: true,
        mode: 'bypassPermissions',
        prompt: 'unauthorized',
        model: '',
      })
      return false
    } catch (e) {
      return String(e).includes('only available to foreground chats')
    }
  }, cwd)
  assert(guard, 'Full access must never propagate to a background writer')
  await w.locator('textarea').fill('/comp')
  await w.locator('.slashPopup').waitFor()
  await w.locator('textarea').press('Tab')
  assert.equal((await w.locator('textarea').inputValue()).trim(), '/compact')
  await w.locator('textarea').fill('')
  const buddy =
    existsSync('.reference/claude-pet/clawd-pet/hooks/sprites.ts') && process.env.CLAUDEBASE_NO_BUDDY !== '1'
  const mascot = w.locator('.compose .clawd canvas')
  if (buddy) {
    await mascot.waitFor({ timeout: 4500 })
    const pic = await mascot.boundingBox()
    const box = await w.locator('.compose').boundingBox()
    assert(
      pic &&
        box &&
        Math.abs(pic.y + pic.height - box.y) <= 1.5 &&
        pic.x >= box.x &&
        pic.x + pic.width <= box.x + box.width + 1,
    )
    await w.waitForTimeout(500)
    assert.equal(await mascot.count(), 1)
    assert(Math.abs((await mascot.boundingBox())!.x - pic.x) > 12)
    await mascot.evaluate((canvas) => canvas.parentElement!.getAnimations()[0].finish())
    await w.waitForFunction(
      () =>
        document.querySelector<HTMLCanvasElement>('.clawd canvas')?.style.scale.startsWith('1') &&
        document.querySelector<HTMLCanvasElement>('.clawd canvas')?.dataset.clip === 'walk',
    )
    const left = await mascot.boundingBox()
    await w.waitForTimeout(400)
    assert((await mascot.boundingBox())!.x > left!.x + 8)
    await w.emulateMedia({ reducedMotion: 'reduce' })
    await w.locator('.clawd canvas[data-clip=stand]').waitFor({ timeout: 2500 })
    await w.emulateMedia({ reducedMotion: 'no-preference' })
    await w.locator('.clawd canvas[data-clip=walk]').waitFor({ timeout: 2500 })
    await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize())
    await w.waitForTimeout(600)
    const hidden = await w.evaluate(() => [
      document.hidden,
      document.querySelector('.clawd canvas')?.getAttribute('data-clip'),
    ])
    await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].restore())
    console.log('minimized', hidden)
    assert.equal(hidden[1], 'stand')
    await w.locator('.clawd canvas[data-clip=walk]').waitFor()
    const frame = await mascot.getAttribute('data-clip')
    await mascot.dispatchEvent('pointerdown', { button: 0 })
    await w.waitForFunction(
      (src) => document.querySelector('.clawd canvas')?.getAttribute('data-clip') !== src,
      frame,
      { timeout: 1000 },
    )
  }
  await w.getByTitle('Effort and Ultracode').click()
  await w.getByRole('slider', { name: 'Effort level' }).waitFor({ timeout: 12000 })
  assert.equal(modelRequests, 0)
  await w.keyboard.press('Escape')
  await w.getByTitle('Model', { exact: true }).click()
  assert.equal(await w.locator('.veil').count(), 0)
  await w.locator('.modelMenu [role=option]').first().waitFor()
  const anchor = await w.locator('.modelMenu').boundingBox()
  assert(
    anchor && anchor.y + anchor.height <= (await w.getByTitle('Model', { exact: true }).boundingBox())!.y + 1,
  )
  await w.screenshot({ path: '.test/model.png' })
  await w.keyboard.press('ArrowDown')
  await w.keyboard.press('Enter')
  await w.locator('.modelMenu').waitFor({ state: 'hidden' })
  await w.getByTitle('Model', { exact: true }).click()
  await w.keyboard.press('Escape')
  await w.locator('.modelMenu').waitFor({ state: 'hidden' })
  await w.getByTitle('Model', { exact: true }).click()
  await w.getByPlaceholder('Filter or enter an exact model ID').fill('unknown-effort-model')
  await w.getByText('Use ID').click()
  await w.getByTitle('Effort and Ultracode').click()
  await w.getByText(/No levels reported/).waitFor()
  assert.equal(await w.getByRole('slider').count(), 0)
  await w.keyboard.press('Escape')
  await w.getByTitle('Model', { exact: true }).click()
  await w.getByPlaceholder('Filter or enter an exact model ID').fill('claude-sonnet-4-6')
  await w.getByText('Use ID').click()
  await w.getByTitle('Effort and Ultracode').click()
  const slider = w.getByRole('slider', { name: 'Effort level' })
  assert.equal(await slider.getAttribute('max'), '3')
  assert(await w.getByRole('switch', { name: 'Ultracode' }).isDisabled())
  await w.keyboard.press('Escape')
  await w.getByTitle('Model', { exact: true }).click()
  await w.getByPlaceholder('Filter or enter an exact model ID').fill('claude-opus-4-8')
  await w.getByText('Use ID').click()
  await w.getByTitle('Effort and Ultracode').click()
  let track = await slider.boundingBox()
  assert(track)
  assert.equal(await slider.getAttribute('max'), '4')
  assert.equal(await w.locator('[role=dialog] .clawd').count(), 0)
  await slider.click({ position: { x: track.width / 2, y: track.height / 2 } })
  assert.equal(await slider.getAttribute('aria-valuetext'), 'medium')
  track = await slider.boundingBox()
  assert(track)
  await w.mouse.move(track.x + track.width / 2, track.y + track.height / 2)
  await w.mouse.down()
  await w.mouse.move(track.x + track.width - 8, track.y + track.height / 2, { steps: 10 })
  await w.mouse.up()
  assert.equal(await slider.getAttribute('aria-valuetext'), 'xhigh')
  await slider.press('ArrowLeft')
  assert.equal(await w.locator('.effortControl output').textContent(), 'high')
  assert.equal(await w.locator('.veil').count(), 0)
  await w.getByRole('switch', { name: 'Ultracode' }).click()
  await w.locator('.effortMenu').screenshot({ path: '.test/effort.png' })
  await w.locator('textarea').click()
  assert.equal(await w.locator('.effortMenu').count(), 0)
  await w.locator('.ultra').waitFor()
  await w.getByTitle('Commands and skills').click()
  await w.getByPlaceholder('Filter commands and skills').fill('context')
  await w.locator('.commandList button').first().click()
  assert.equal((await w.locator('textarea').inputValue()).trim(), '/context')
  await w.locator('textarea').fill('')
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
  if (buddy)
    await w.evaluate(() => {
      const old = Element.prototype.animate
      ;(window as any).shifts = []
      Element.prototype.animate = function (...args) {
        if (this.matches('.clawd canvas') && (args[1] as KeyframeAnimationOptions).iterations !== Infinity)
          (window as any).shifts.push((args[1] as KeyframeAnimationOptions).duration)
        return old.apply(this, args)
      }
    })
  await w.getByTitle('Open in panel').click()
  await w.locator('.panelmenu button').filter({ hasText: 'Files' }).click()
  await w.locator('.file-tree').waitFor()
  await w.locator('textarea').fill('first-turn · Hello from 東京')
  await w.locator('textarea').press('Enter')
  await w.getByText('Allow once').waitFor()
  if (buddy) assert.notEqual(await mascot.getAttribute('data-clip'), 'laptop')
  await w.screenshot({ path: '.test/approval.png' })
  assert.equal(received, 3)
  await w.locator('.sentPhoto img').nth(2).waitFor()
  assert.equal((await readdir(join(user, 'temporary-images'))).length, 3)
  await w.getByText('Allow once').click()
  if (buddy) {
    await w.locator('.workstations').waitFor()
    assert.equal(await w.locator('.workstations svg').count(), 4)
    await w.screenshot({ path: '.test/super15.png' })
  }
  await w.locator('.usage').filter({ hasText: 'Complete' }).waitFor()
  await w
    .locator('.file-entry[data-file="hello.txt"] .treeStats')
    .filter({ hasText: /U.*\+1/ })
    .waitFor()
  await w.getByTitle('Close Files', { exact: true }).click()
  if (buddy)
    await w.waitForFunction(
      () => document.querySelector<HTMLCanvasElement>('.clawd canvas')?.width === 48,
      undefined,
      { timeout: 3000 },
    )
  assert.equal((await readdir(join(user, 'temporary-images'))).length, 0)
  assert.equal(await readFile(join(cwd, 'hello.txt'), 'utf8'), 'Hello 東京')
  if (buddy) {
    assert.deepEqual(await w.evaluate(() => (window as any).shifts), [700])
    assert.equal(await w.locator('article canvas').count(), 0)
    await w.locator('.compose .clawd canvas.super').waitFor()
    assert.equal(await mascot.count(), 1)
  }
  await w.locator('.prose table strong').getByText('Ready').waitFor()
  assert.equal(await w.evaluate(() => !!(window as any).pwn), false)
  await w.locator('.prose pre .hljs-keyword').first().waitFor()
  assert.equal(await w.locator('.switchRaw,.timeline').count(), 0)
  assert.equal(await w.locator('.trace').getAttribute('aria-expanded'), 'false')
  assert.equal(await w.locator('.replyActions .usage').innerText(), 'Complete')
  const gap = await w.evaluate(
    () =>
      document.querySelector('.replyActions')!.getBoundingClientRect().top -
      document.querySelector('.prose')!.getBoundingClientRect().bottom,
  )
  assert(Math.round(gap) >= 6 && Math.round(gap) <= 8)
  await app!.evaluate(({ clipboard }) => {
    clipboard.writeText = async (text) => {
      ;(globalThis as any).testCopy = text
    }
  })
  await w.getByTitle('Copy response').first().click()
  await w.locator('.replyActions [title=Copied]').first().waitFor()
  assert((await app!.evaluate(() => (globalThis as any).testCopy)).includes('**Ready**'))
  await w.screenshot({ path: '.test/folded.png' })
  await w.getByTitle('Context inspector').click()
  await w
    .locator('.inspector')
    .filter({ hasText: /of .*tokens/ })
    .waitFor()
  await w.screenshot({ path: '.test/context.png' })
  await w.getByText('Compact now', { exact: true }).click({ timeout: 3000 })
  await w.locator('.inspector').getByText('Cancel').click()
  await w.keyboard.press('Escape')
  const quote = async (selector: string) => {
    const node = w.locator(selector).first()
    await node.scrollIntoViewIfNeeded()
    await node.evaluate((el) => {
      const r = document.createRange()
      r.selectNodeContents(el)
      const sel = getSelection()!
      sel.removeAllRanges()
      sel.addRange(r)
    })
    await w.locator('.replySelection').click({ timeout: 3000 })
    assert(await w.locator('textarea').evaluate((el) => el === document.activeElement))
    return await w.locator('.quoted span').textContent()
  }
  await w.locator('.formula math').first().waitFor()
  assert.equal(await quote('.formula'), '$x^2+1$')
  await w.getByTitle('Remove quote').click()
  assert.equal(await quote('.prose p code'), 'sample')
  await w.getByTitle('Remove quote').click()
  assert.equal(await quote('.prose pre code'), 'const value = 1\nlet result = value')
  await w.screenshot({ path: '.test/reply.png' })
  await w.getByTitle('Remove quote').click()
  assert.equal(modelRequests, 2)
  await w.locator('.trace').click()
  await w.locator('.timeline summary').first().click()
  await w.locator('.timeline .inlineDiff .add').filter({ hasText: 'Hello 東京' }).waitFor()
  await w.getByTitle('Copy diff').click()
  await w.locator('.timeline .diffBar [title=Copied]').waitFor()
  assert((await app!.evaluate(() => (globalThis as any).testCopy)).includes('+Hello 東京'))
  await w.locator('.timeline summary').first().click()
  await w.locator('.resultCard button').getByText('View changes').click()
  await w.locator('.review .paths .row').first().waitFor()
  assert.equal(await w.getByLabel('Review scope').inputValue(), 'Last turn')
  await w.getByLabel('Review scope').selectOption('Uncommitted')
  await w.locator('.review .paths').getByText('hello.txt', { exact: true }).click()
  await w.locator('.review .add').filter({ hasText: 'Hello 東京' }).waitFor()
  assert.equal(await w.locator('.review .add .newLine').first().innerText(), '1')
  await w.screenshot({ path: '.test/chat.png' })
  const openTab = async (name: string) => {
    await w.getByTitle('Open in panel').click()
    await w.locator('.panelmenu button').filter({ hasText: name }).first().click()
  }
  await w.locator('.review .paths .row').first().click({ button: 'right' })
  await w.locator('.fileMenu').getByText('Copy relative path').waitFor()
  await w.screenshot({ path: '.test/file-menu.png' })
  await w.keyboard.press('Escape')
  assert.equal(await w.locator('.fileMenu').count(), 0)
  await w.locator('.prose .reference[data-file="hello.txt"]').first().click()
  await w.locator('.file-preview mark').filter({ hasText: 'Hello 東京' }).waitFor()
  await openTab('Files')
  await w.locator('.file-entry[data-file="hello.txt"]').click()
  await w.locator('.file-preview pre').filter({ hasText: 'Hello 東京' }).waitFor()
  await w.getByTitle('Reference in prompt').click()
  await w.locator('.compose .files').getByText('hello.txt').click()
  await w.screenshot({ path: '.test/files.png' })
  await w.locator('.prose .reference[data-web]').first().click()
  await w.locator('.resultCard').filter({ hasText: 'Isolated preview' }).waitFor()
  await w.getByTitle('Close Browser', { exact: true }).click()
  await openTab('Browser')
  const address = w.getByLabel('Website address')
  const origin = 'http://127.0.0.1:' + addr.port
  await address.fill('file:///C:/Windows/win.ini')
  await address.press('Enter')
  await w.getByText('Check the address', { exact: true }).waitFor()
  await address.fill('127.0.0.1:' + addr.port + '/retry')
  await address.press('Enter')
  await w.getByText('Could not load this page').waitFor({ timeout: 6000 })
  const visible = () =>
    app!.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].contentView.children[0]?.getVisible(),
    )
  await w.waitForTimeout(300)
  assert.equal(await visible(), false)
  await w.locator('.toolpanel').screenshot({ path: '.test/browser-error.png' })
  retry = true
  await w.getByRole('button', { name: 'Retry', exact: true }).click()
  await w.getByText('Could not load this page').waitFor({ state: 'hidden' })
  await w.waitForFunction(() => document.querySelector('.webhost')?.getAttribute('aria-busy') === 'false')
  assert(await visible(), 'Retry reveals native page')
  await address.fill(origin + '/preview')
  await address.press('Enter')
  let verified = false
  for (let i = 0; i < 60 && !verified; i++) {
    verified = await app!.evaluate(async ({ webContents }) => {
      const wc = webContents
        .getAllWebContents()
        .find((w) => w.getTitle() === 'Isolated preview' && w.getURL().endsWith('/preview'))
      if (!wc) return false
      return wc.executeJavaScript(
        "typeof window.base==='undefined'&&typeof require==='undefined'&&document.body.innerText.includes('Local preview')",
      )
    })
    if (!verified) await w.waitForTimeout(100)
  }
  assert(verified, 'isolated local browser')
  const webbox = await w.locator('.webhost').boundingBox()
  const bounds = await app!.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].contentView.children[0].getBounds(),
  )
  assert(
    webbox &&
      Math.abs(bounds.x - webbox.x) < 2 &&
      Math.abs(bounds.y - webbox.y) < 2 &&
      Math.abs(bounds.height - webbox.height) < 2,
  )
  await w.getByTitle('Back', { exact: true }).click()
  await w.waitForFunction(() =>
    document.querySelector<HTMLInputElement>('.webbar input')?.value.endsWith('/retry'),
  )
  await w.getByTitle('Forward', { exact: true }).click()
  await w.waitForFunction(() =>
    document.querySelector<HTMLInputElement>('.webbar input')?.value.endsWith('/preview'),
  )
  await w.getByTitle('Expand panel').click()
  await w.getByTitle('Restore panel').click()
  await w.getByTitle('Effort and Ultracode').click()
  assert(await visible())
  await w.keyboard.press('Escape')
  await w.locator('[role=dialog]').waitFor({ state: 'hidden' })
  assert(await visible())
  assert(
    await w.evaluate(() =>
      window.base.browser('go', 'file:///C:/Windows/win.ini').then(
        () => false,
        () => true,
      ),
    ),
  )
  await w.getByTitle('Browser home').click()
  await w.getByText('Preview a website').waitFor()
  assert.equal(await address.inputValue(), '')
  if (process.env.CLAUDEBASE_HTTPS_TEST === '1') {
    await address.fill('example.com')
    await address.press('Enter')
    await w.waitForFunction(
      () =>
        document.querySelector<HTMLInputElement>('.webbar input')?.value === 'https://example.com/' &&
        document.querySelector('.webhost')?.getAttribute('aria-busy') === 'false',
    )
    assert(await visible())
    assert(
      await app!.evaluate(({ webContents }) =>
        webContents.getAllWebContents().some((c) => c.getTitle() === 'Example Domain'),
      ),
    )
    const capture = await app!.evaluate(async ({ webContents }) => {
      const site = webContents.getAllWebContents().find((c) => c.getTitle() === 'Example Domain')
      return (await site!.capturePage()).toPNG().toString('base64')
    })
    await writeFile('.test/browser-https.png', Buffer.from(capture, 'base64'))
    console.log('PASS HTTPS example.com')
  } else {
    await address.fill(origin + '/preview')
    await address.press('Enter')
    await w.waitForFunction(
      () =>
        document.querySelector<HTMLInputElement>('.webbar input')?.value.endsWith('/preview') &&
        document.querySelector('.webhost')?.getAttribute('aria-busy') === 'false',
    )
  }
  if (buddy) {
    await w.getByTitle('Effort and Ultracode').click()
    await w.getByRole('switch', { name: 'Ultracode' }).click()
    await w.keyboard.press('Escape')
    assert.deepEqual(await w.evaluate(() => (window as any).shifts), [700])
    await w.locator('textarea').fill('mode off')
    await w.locator('textarea').press('Enter')
    await w.locator('.prose').nth(1).waitFor()
    await w.locator('.usage').filter({ hasText: 'Complete' }).last().waitFor()
    await w.locator('.clawd canvas:not(.super)').waitFor()
    assert.deepEqual(await w.evaluate(() => (window as any).shifts), [700, 700])
  }
  await openTab('Terminal')
  assert.equal(await visible(), false)
  await w.locator('.xterm-rows').filter({ hasText: 'PS ' }).waitFor({ timeout: 12000 })
  await w.locator('.xterm-screen').click()
  await w.keyboard.type('Write-Output (100 + 23)')
  await w.keyboard.press('Enter')
  await w.locator('.xterm-rows').filter({ hasText: '123' }).waitFor({ timeout: 6000 })
  await w.screenshot({ path: '.test/terminal.png' })
  await w.getByTitle('Commands and skills').click()
  await w.getByPlaceholder('Filter commands and skills').fill('/doctor')
  await w.locator('.commandList button').filter({ hasText: '/doctor' }).first().click()
  await w.getByText('Insert /doctor').waitFor()
  await w
    .locator('.conversation .cb-terminal:visible .xterm-rows')
    .filter({ hasText: /Claude|trust|theme|welcome/i })
    .waitFor({ timeout: 15000 })
  await w.screenshot({ path: '.test/claude-terminal.png' })
  assert.equal(await w.locator('.conversation .cb-terminal:visible').count(), 1)
  await w.locator('.conversation .xterm-screen').click()
  for (let i = 0; i < 4 && (await w.locator('.conversation .cb-terminal:visible').count()); i++) {
    await w.keyboard.press('Control+c')
    await w.waitForTimeout(250)
  }
  await w.locator('.conversation .compose').waitFor()
  await w
    .locator('.toast button[title="Dismiss"]')
    .first()
    .click({ timeout: 300 })
    .catch(() => {})
  await w.getByTitle('Add panel tab').click()
  await w.screenshot({ path: '.test/menu.png' })
  await w.locator('.panelmenu').getByText('Review').click()
  const a = w.getByRole('tab', { name: 'Review', exact: true })
  const b = w.getByRole('tab', { name: 'Files', exact: true })
  const beforeMove = await w.getByRole('tab').allTextContents()
  await a.dragTo(b)
  await w.waitForFunction(
    (first) => document.querySelector('[role=tab]')?.textContent !== first,
    beforeMove[0],
    { timeout: 2000 },
  )
  assert.deepEqual((await w.getByRole('tab').allTextContents()).slice(0, 2), ['Files', 'Review'])
  await a.dragTo(b)
  await w.waitForFunction(
    (first) => document.querySelector('[role=tab]')?.textContent === first,
    beforeMove[0],
    { timeout: 2000 },
  )
  await w.locator('.panelbar button[title=Terminal]').click()
  await w.locator('.xterm-rows').filter({ hasText: '123' }).waitFor()
  await w.getByTitle('Close Terminal', { exact: true }).click()
  await w.getByText('Keep running', { exact: true }).click()
  await openTab('Terminal')
  await w.locator('.xterm-rows').filter({ hasText: '123' }).waitFor()
  await w.getByTitle('Close Terminal', { exact: true }).click()
  await w.getByText('Stop terminal', { exact: true }).click()
  await w.getByTitle('Toggle side panel').click()
  console.log('PASS preview, file references, session controls, integrated terminal and tab retention')
  await w.getByTitle('Rename session').click()
  await w.locator('[name=title]').fill('First conversation')
  await w.getByText('Save', { exact: true }).click()
  await w.locator('nav').getByText('First conversation').waitFor()
  await w.getByTitle('Open project', { exact: true }).click()
  await w.locator('.bar').getByTitle('Atlas', { exact: true }).waitFor()
  await w.locator('.roots').getByText('Orbit').click()
  await w.locator('.bar').getByTitle('Orbit', { exact: true }).waitFor()
  await app!.close()
  w = await launch()
  await w
    .locator('.prose')
    .getByText(/Fixture response/)
    .first()
    .waitFor()
  await w.locator('.sentPhoto').first().scrollIntoViewIfNeeded()
  await w.locator('.sentPhoto img').nth(2).waitFor()
  await w.locator('.sentPhoto').first().click()
  await w.locator('.preview').waitFor()
  assert.equal(await w.getByText('Remove image', { exact: true }).count(), 0)
  await w.keyboard.press('Escape')
  assert((await w.locator('.tokens').innerText()).includes(buddy ? '45' : '30'))
  assert.equal(await w.locator('article canvas').count(), 0)
  assert.equal(await quote('.prose table strong'), 'Ready')
  await w.locator('textarea').fill('second-turn')
  await w.locator('textarea').press('Enter')
  await w.locator('.usage').filter({ hasText: 'Complete' }).waitFor()
  assert(restored)
  assert(quoted)
  await w.locator('#search').fill('first-turn')
  await w.locator('nav').getByText('First conversation').waitFor()
  hold = true
  await w.locator('textarea').fill('interrupt me')
  await w.locator('textarea').press('Enter')
  for (let i = 0; i < 200 && !waiting; i++) await new Promise((r) => setTimeout(r, 50))
  assert(waiting)
  if (buddy) {
    await w.locator('.clawd canvas[data-clip=laptop]').waitFor()
    await w.waitForTimeout(1300)
    await w.screenshot({ path: '.test/laptop.png' })
  }
  await w.getByTitle('Stop turn (Esc)').click()
  await w.getByText(/Turn interrupted/).waitFor()
  if (buddy) await w.locator('.clawd span').waitFor({ state: 'hidden' })
  await w.locator('.usage').filter({ hasText: 'Stopped' }).waitFor()
  hold = false
  await w.locator('aside .new').click()
  write = join(cwd, 'denied.txt')
  await w.locator('textarea').fill('permission fixture')
  await w.locator('textarea').press('Enter')
  await w.locator('.approve').getByText('Deny', { exact: true }).click()
  await w.locator('.trace .red').filter({ hasText: '1 tool error' }).waitFor()
  assert(!existsSync(write || join(cwd, 'denied.txt')))
  await w.locator('.trace').click()
  await w.locator('.timeline .red').first().waitFor()
  await w.screenshot({ path: '.test/denied.png' })
  await w.getByTitle('Context inspector').click()
  await w.getByText('Compact now', { exact: true }).click()
  await w.getByText('Run /compact', { exact: true }).click()
  await w.locator('.bubble').filter({ hasText: '/compact' }).waitFor()
  await w.getByTitle('Stop turn (Esc)').waitFor({ state: 'hidden', timeout: 25000 })
  await w.getByText('Claude Code compacted the context.', { exact: true }).waitFor()
  await w.getByTitle('Context inspector').click()
  await w
    .locator('.inspector')
    .filter({ hasText: /manual/ })
    .waitFor()
  await w.screenshot({ path: '.test/compact.png' })
  await w.keyboard.press('Escape')
  reject = true
  await w.locator('textarea').fill('credential error fixture')
  await w.locator('textarea').press('Enter')
  await w.locator('.usage').filter({ hasText: 'Failed' }).last().waitFor()
  await w.locator('.note.error').first().waitFor()
  reject = false
  await w.locator('aside .new').click()
  await w.locator('aside footer button').first().click()
  await w.getByPlaceholder('Search settings').fill('cpu')
  await w.locator('.inspect h3').filter({ hasText: /MiB ·/ }).waitFor()
  await w.getByPlaceholder('Search settings').fill('')
  await w.locator('.settingsNav').getByText('Clawd', { exact: true }).click()
  await w.screenshot({ path: '.test/settings.png' })
  if (buddy) {
    const toggle = w.getByRole('switch', { name: /Show Clawd/ })
    const mascot = w.locator('.compose .clawd canvas')
    await mascot.waitFor()
    await toggle.click()
    await mascot.waitFor({ state: 'hidden' })
    await toggle.click()
    await mascot.waitFor()
  } else if (process.env.CLAUDEBASE_NO_BUDDY === '1') {
    await w.locator('.petMissing').waitFor()
    await app!.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    }, resolve('.reference/claude-pet/clawd-pet/hooks/sprites.ts'))
    assert.equal(await w.locator('.clawd').count(), 0)
    await w.keyboard.press('Escape')
    await w.screenshot({ path: '.test/unavailable.png' })
    await w.locator('.petMissing').click()
    await w.locator('.clawd canvas').waitFor()
    await w.locator('aside footer button').first().click()
  }
  await w.locator('.settingsNav').getByText('MCP Servers').click()
  await w.getByRole('switch', { name: 'Show Computer Use panel' }).click()
  await w.keyboard.press('Escape')
  await openTab('Computer Use')
  await w
    .locator('.computer')
    .getByText(/No connection reported/)
    .waitFor()
  await w.getByTitle('Close Computer Use').click({ button: 'middle' })
  assert.equal(await w.locator('.computer').count(), 0)
  await w.locator('aside footer button').first().click()
  await w.locator('.settingsNav').getByText('Appearance').click()
  await w.getByText('light', { exact: true }).click()
  await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(880, 650))
  await w.locator('.app.light').waitFor()
  await w.keyboard.press('Escape')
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
