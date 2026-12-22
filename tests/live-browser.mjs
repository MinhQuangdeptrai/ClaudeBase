import { _electron as electron } from 'playwright-core'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { mkdtemp, mkdir, writeFile, readFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { records } from '../src/telemetry.ts'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
const root = await mkdtemp(join(tmpdir(), 'CB-live-check-')),
  user = join(root, 'profile'),
  cwd = join(root, 'BrowserCheck')
await mkdir(user)
await mkdir(cwd)
const [exe, model] = process.argv.slice(2)
await mkdir('.test', { recursive: true })
if (!exe || !model) throw Error('Requires an executable and model. Uses live provider tokens.')
await writeFile(
  join(user, 'preferences.json'),
  JSON.stringify({ cwd, roots: [cwd], model, selected: {}, interrupted: {}, theme: 'deep' }),
)
const code = randomBytes(6).toString('hex')
let verified = false
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  if (req.url === '/check?name=Orion') {
    verified = true
    res.end('<title>Verified</title><p>Verification code: ' + code + '</p>')
  } else
    res.end(
      '<title>Browser check</title><form action="/check"><input name="name" placeholder="Name"><button>Verify</button></form>',
    )
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port + '/'
let app
try {
  assert((await stat(resolve(exe))).isFile(), 'Expected a packaged executable')
  app = await electron.launch({
    executablePath: resolve(exe),
    args: ['--user-data-dir=' + user],
    timeout: 25000,
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(10000)
  const prompt = w.getByLabel('Prompt', { exact: true })
  await w.evaluate(() => {
    window.live = []
    window.base.onEvent((e) => {
      if (e.type === 'init') window.live.push([e.type, e.model, e.permission])
      if (e.type === 'delta') window.live.push(['first-text'])
      if (e.type === 'end')
        window.live.push([e.status, e.usage?.input, e.usage?.output, e.usage?.cacheRead, e.usage?.cacheWrite])
    })
  })
  const switchTo = async (name) => {
    await w.locator('.sessionTab.selected').click({ button: 'right' })
    await w.locator('.viewMenu').getByRole('button', { name, exact: true }).click()
  }
  const send = async (msg, stage) => {
    const start = Date.now()
    await prompt.fill(msg)
    await prompt.press('Enter')
    if (stage === 'read') {
      await w.getByTitle('Stop turn (Esc)').waitFor()
      for (let j = 0; j < 2; j++) {
        await switchTo('Native CLI')
        await w.locator('.runtimeNotice').filter({ hasText: 'Live SDK events' }).waitFor()
        assert.equal(await w.locator('.conversation .cb-terminal').count(), 0)
        await switchTo('Chat')
        await prompt.waitFor()
      }
      console.log('PASS two active view round trips')
    }
    for (let i = 0; i < 180; i++) {
      await w.waitForTimeout(1000)
      const rows = (await records(join(user, 'diagnostics'))).filter((r) => Date.parse(r.timestamp) >= start)
      const status = rows.find(
        (r) => r.component === 'session' && ['done', 'failed', 'stopped'].includes(r.event),
      )
      assert.equal(
        await w.locator('.approve').isVisible(),
        false,
        'Unexpected approval prompt in Full access',
      )
      if (status) {
        const text = await w.locator('.conversation .prose').last().innerText()
        console.log(
          stage,
          status.event,
          'elapsed',
          Date.now() - start,
          'ms',
          rows.filter((r) => r.method === 'panelReady' && r.event === 'response').length,
          'panel calls',
          'code received',
          text.includes(code),
          'browser visible',
          await w.getByLabel('Website address').isVisible(),
          'grant',
          await w.getByTitle('Revoke panel access').isVisible(),
        )
        assert.equal(status.event, 'done')
        return text.includes(code)
      }
    }
    throw Error('Turn timeout')
  }
  console.log('profile', root)
  await prompt.waitFor()
  console.log('model', await w.getByLabel(/^Model ·/).getAttribute('aria-label'))
  await w.getByRole('button', { name: 'Full access', exact: true }).waitFor()
  if (process.argv.includes('--resume')) {
    await send('Chào bạn. Đây là phiên thử giao diện, không dùng công cụ, chỉ chào lại ngắn gọn.', 'initial')
    await w.getByTitle('Revoke panel access').waitFor()
    await send('mở built in browser', 'open')
    await w.getByLabel('Website address').waitFor()
  }
  const result = await send(
    'Dùng Browser tích hợp của ClaudeBase vào ' +
      url +
      ' nhập Orion vào ô Name, bấm Verify rồi cho tôi biết mã xác minh trên trang kết quả. Chỉ dùng Browser tích hợp, không dùng shell hoặc trình duyệt ngoài.',
    'read',
  )
  assert(verified && result)
  assert(
    await app.evaluate(
      ({ webContents }, url) =>
        webContents.getAllWebContents().some((c) => c.getURL() === url && c.getTitle() === 'Verified'),
      url + 'check?name=Orion',
    ),
  )
  console.log('PASS live CLI Browser, form submission, code and guest URL')
  if (process.argv.includes('--resume')) {
    await w.screenshot({ path: '.test/resumed-browser.png' })
  } else {
    await send(
      'Giữ nguyên trang đang mở. Trong dự án thử này tạo check.lua trả về số 20, sửa thành 21 bằng Edit rồi đọc lại file để kiểm tra.',
      'file',
    )
    assert.match(await readFile(join(cwd, 'check.lua'), 'utf8'), /return\s+21\b/)
    assert.equal(await w.getByLabel('Website address').inputValue(), url + 'check?name=Orion')
    console.log('PASS file and retained address', await w.evaluate(() => window.live))
    const image = await app.evaluate(async ({ webContents }) =>
      (
        await webContents
          .getAllWebContents()
          .find((c) => c.getTitle() === 'Verified')
          .capturePage()
      )
        .toPNG()
        .toString('base64'),
    )
    await writeFile('.test/real-guest.png', Buffer.from(image, 'base64'))
    await w.screenshot({ path: '.test/real-form.png' })
    await prompt.fill('Hãy giải thích cách viết kiểm thử đơn vị cho hàm Lua vừa tạo, không sửa file.')
    await prompt.press('Enter')
    await w.waitForFunction(() => window.live.filter((r) => r[0] === 'init').length === 3, null, {
      timeout: 30000,
    })
    await w.getByTitle('Stop turn (Esc)').click()
    await w.waitForFunction(() => window.live.some((r) => r[0] === 'stopped'), null, { timeout: 30000 })
    console.log('PASS cancellation', await w.evaluate(() => window.live))
    await app.close()
    app = await electron.launch({ executablePath: resolve(exe), args: ['--user-data-dir=' + user] })
    const restored = await app.firstWindow()
    await restored
      .locator('.conversation .prose')
      .filter({ hasText: code })
      .first()
      .waitFor({ timeout: 20000 })
    assert.equal(await restored.getByTitle('Stop turn (Esc)').count(), 0)
    console.log('PASS restored actual transcript without replay')
  }
} catch (err) {
  if (app)
    await app
      .windows()[0]
      ?.screenshot({ path: '.test/live17-failed.png', timeout: 3000 })
      .catch(() => {})
  await reportFailures(user).catch(() => console.warn('Diagnostics unavailable'))
  throw err
} finally {
  await app?.close()
  server.closeAllConnections()
  server.close()
}

async function reportFailures(profile) {
  const client = new Client({ name: 'cb-live-test', version: '1' })
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [resolve('scripts/diagnostics.mjs'), profile],
      }),
    )
    const result = await client.callTool({ name: 'cb_get_errors', arguments: { limit: 5 } })
    const { items } = JSON.parse(result.content[0].text)
    console.log(
      'Diagnostic failures',
      items.map(({ component, event, method, correlationId }) => ({
        component,
        event,
        method,
        correlationId,
      })),
    )
  } finally {
    await client.close()
  }
}
