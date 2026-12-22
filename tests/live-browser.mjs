import { _electron as electron } from 'playwright-core'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { records } from '../src/telemetry.ts'
import assert from 'node:assert/strict'
const root = await mkdtemp(join(tmpdir(), 'CB-live-check-')),
  user = join(root, 'profile'),
  cwd = join(root, 'BrowserCheck')
await mkdir(user)
await mkdir(cwd)
const [exe, model] = process.argv.slice(2)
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
  app = await electron.launch({
    executablePath: resolve(exe),
    args: ['--user-data-dir=' + user],
    timeout: 25000,
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(10000)
  const prompt = w.getByLabel('Prompt', { exact: true })
  const send = async (msg, stage) => {
    const start = Date.now()
    await prompt.fill(msg)
    await prompt.press('Enter')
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
  await send('Chào bạn. Đây là phiên thử giao diện, không dùng công cụ, chỉ chào lại ngắn gọn.', 'initial')
  await w.getByTitle('Revoke panel access').waitFor()
  await send('mở built in browser', 'open')
  await w.getByLabel('Website address').waitFor()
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
  console.log('PASS live CLI resumed Browser, form submission, code and guest URL')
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
} finally {
  await app?.close()
  server.closeAllConnections()
  server.close()
}
