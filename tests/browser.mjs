import { _electron as electron } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { pageAction } from '../src/browser-controls.ts'
const root = await mkdtemp(join(tmpdir(), 'CB-browser-'))
const server = createServer((req, res) => {
  if (req.url === '/hang') return
  if (req.url === '/broken') {
    res.destroy()
    return
  }
  if (req.url === '/redirect') {
    res.writeHead(302, { location: '/app' }).end()
    return
  }
  res.writeHead(200, { 'Content-Type': 'text/html' })
  if (req.url === '/forms') {
    res.end(`<h1>Loading</h1>
      <form id="first"><input aria-label="Lookup"><button>Submit</button></form>
      <form id="second"><input aria-label="Lookup"><input type="password"></form>
      <select><optgroup disabled><option>Unavailable</option></optgroup><option>Available</option></select>
      <div style="height:200vh"></div>
      <script>setTimeout(() => document.querySelector("h1").textContent="Ready", 120)</script>`)
    return
  }
  res.end(
    '<title>local test</title><body style="background:#193b47;color:#fff"><h1></h1><a target="_blank" href="/next">New window</a><script>const visits=Number(sessionStorage.n||0)+1;sessionStorage.n=visits;document.querySelector("h1").textContent="Page "+visits+" "+document.cookie;document.cookie="visited=yes; Path=/";</script></body>',
  )
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port
const user = join(root, 'config')
await mkdir(user)
await writeFile(
  join(user, 'preferences.json'),
  JSON.stringify({ roots: [root], cwd: root, selected: {}, interrupted: {}, theme: 'dark', model: '' }),
)
const app = await electron.launch({
  executablePath: resolve(process.argv[2]),
  args: ['--user-data-dir=' + user],
  env: { ...process.env, CLAUDE_CONFIG_DIR: user, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  const input = w.getByLabel('Website address')
  const enter = async (path) => {
    await input.fill(path)
    await input.press('Enter')
  }
  const snapshot = () =>
    app.evaluate(async ({ BrowserWindow }) => {
      const view = BrowserWindow.getAllWindows()[0].contentView.children[0]
      if (!view) return null
      const wc = view.webContents
      return {
        visible: view.getVisible(),
        bounds: view.getBounds(),
        url: wc.getURL(),
        header: await wc.executeJavaScript("document.querySelector('h1')?.textContent").catch(() => ''),
      }
    })
  async function until(pred) {
    for (let i = 0; i < 100; i++) {
      const s = await snapshot()
      if (pred(s)) return s
      await w.waitForTimeout(50)
    }
    throw Error('Browser state ' + JSON.stringify(await snapshot()))
  }
  await w.getByTitle('Open in panel').click()
  await w.locator('.panelmenu button').filter({ hasText: 'Browser' }).click()
  await enter(base + '/redirect')
  await until((s) => s?.visible && s.url.endsWith('/app') && s.header.startsWith('Page 1'))
  await w.getByTitle('Reload', { exact: true }).click()
  await until((s) => s?.header === 'Page 2 visited=yes')
  await enter(base + '/forms')
  await until((s) => s?.header === 'Ready')
  // Exercise the actual isolated-world function in a disposable Electron guest.
  const guest = (code) =>
    app.evaluate(
      ({ BrowserWindow }, source) =>
        BrowserWindow.getAllWindows()[0].contentView.children[0].webContents.executeJavaScriptInIsolatedWorld(
          1367,
          [{ code: source }],
        ),
      code,
    )
  const run = (input, lease = 'first') =>
    guest('(' + pageAction.toString() + ')(' + JSON.stringify(input) + ',' + JSON.stringify(lease) + ')')
  const controls = async () => (await run({ action: 'snapshot' })).controls
  const initial = await controls()
  assert.equal(initial.length, 4)
  const fill = { action: 'fill', ref: initial[0].ref, text: 'sample' }
  assert.match((await run(fill, 'other')).error, /Stale/)
  assert.match((await run({ ...fill, ref: 'unknown' })).error, /Stale/)
  await guest("document.querySelector('input').outerHTML='<input aria-label=Lookup>';true")
  assert.match((await run(fill)).error, /Stale/)
  assert.equal((await run({ ...fill, ref: (await controls())[0].ref })).dispatched, 'fill')
  const before = await controls()
  await guest("document.querySelector('button').setAttribute('form','second');true")
  const changed = await run({ action: 'click', ref: before[1].ref })
  const disabled = await run({ action: 'select', ref: (await controls())[3].ref, text: 'Unavailable' })
  const enterField = { action: 'enter', ref: (await controls())[2].ref }
  assert.equal((await run(enterField)).enter, true)
  const replay = await run(enterField)
  assert.match(changed.error, /Stale/)
  assert.match(disabled.error, /unavailable/)
  assert.match(replay.error, /Stale/)
  assert((await run({ action: 'scrollDown' })).scrollY > 0)
  assert.equal((await run({ action: 'scrollUp' })).scrollY, 0)
  await w.getByTitle('Back', { exact: true }).click()
  await until((s) => s?.url.endsWith('/app') && s.header.startsWith('Page'))
  await w.getByTitle('Forward', { exact: true }).click()
  await until((s) => s?.url.endsWith('/forms') && s.header === 'Ready')
  await enter(base + '/app')
  await until((s) => s?.header.includes('visited=yes'))
  console.log(
    'PASS delayed forms, isolated controls, stale references, lease, single-use Enter and disabled option',
  )
  await w.getByTitle('Expand panel').click()
  await until((s) => s?.visible && s.bounds.width > 800)
  await w.getByTitle('Restore panel').click()
  await until((s) => s?.visible && s.bounds.width < 500)
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].contentView.children[0].webContents.executeJavaScript(
      "document.querySelector('a').click()",
    ),
  )
  await w.waitForTimeout(300)
  assert.equal(await app.evaluate(({ webContents }) => webContents.getAllWebContents().length), 2)
  assert.equal(await w.locator('.popupNotice').count(), 1)
  await enter(base + '/hang')
  await w.getByTitle('Stop', { exact: true }).click()
  await enter(base + '/broken')
  await w.getByText('Could not load this page').waitFor()
  await enter(base + '/app')
  await until((s) => s?.visible && s.header.includes('visited=yes'))
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].contentView.children[0].webContents.forcefullyCrashRenderer(),
  )
  await w.waitForTimeout(650)
  console.log('After renderer crash', await input.inputValue(), await w.locator('.webhost').innerText())
  await w.getByRole('button', { name: 'Retry', exact: true }).click({ timeout: 1700 })
  await until((s) => s?.visible && s.header.includes('visited=yes'))
  await w.getByTitle('Close Browser', { exact: true }).click()
  await until((s) => s === null)
  console.log('PASS redirects, JS, cookies, resize, popups, stop, failures, renderer recovery and disposal')
} finally {
  await app.close()
  server.closeAllConnections()
  server.close()
  await rm(root, { force: true, recursive: true, maxRetries: 8, retryDelay: 250 })
}
