// Attended, real CLI test. Approve only the isolated workspace in the native dialog.
import { _electron as electron } from 'playwright-core'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const [exe, model] = process.argv.slice(2)
const attended = process.argv.includes('--attended-screen')
assert(exe && model, 'Pass a packaged app and an exact model ID. Uses live provider tokens.')
const root = await mkdtemp(join(tmpdir(), 'CB-DeskDive-')),
  cwd = join(root, 'DesktopCheck'),
  user = join(root, 'profile')
for (const dir of [user, cwd, '.test']) await mkdir(dir, { recursive: true })
await writeFile(
  join(user, 'preferences.json'),
  JSON.stringify({ cwd, roots: [cwd], selected: {}, interrupted: {}, model, theme: 'deep' }),
)
console.log('Workspace', cwd)
const app = await electron.launch({ executablePath: resolve(exe), args: ['--user-data-dir=' + user] })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(15000)
  await w.getByTitle('DeskDive · Computer Use').click()
  await w.getByText('Authorize DeskDive', { exact: true }).waitFor()
  assert.equal(await w.evaluate(() => window.base.desktopStatus()), null)
  await w.screenshot({ path: '.test/desk-panel.png' })
  console.log('Confirm next turn for DesktopCheck')
  await w.getByText('Authorize DeskDive', { exact: true }).click()
  await w.locator('.deskShortcut').filter({ hasText: 'Authorized' }).waitFor({ timeout: 120000 })
  await w.evaluate(() => {
    window.statusEvents = []
    window.base.onEvent((e) => {
      if (e.type === 'approval') window.ddApproval = e.approval
      if (e.type === 'init')
        window.statusEvents.push({ tools: e.desktopTools, permission: e.permission, model: e.model })
      if (e.type === 'approval') window.statusEvents.push({ approval: e.approval.tool })
      if (e.type === 'entry' && e.entry.kind === 'tool')
        window.statusEvents.push({ tool: e.entry.tool, id: e.entry.toolId })
      if (e.type === 'entry' && e.entry.kind === 'result')
        window.statusEvents.push({ result: e.entry.toolId, failed: e.entry.failed })
      if (e.type === 'end') window.statusEvents.push({ status: e.status })
    })
  })
  const prompt = w.getByLabel('Prompt', { exact: true })
  await prompt.fill(
    attended
      ? 'Dùng đúng MCP DeskDive. Gọi session_status, desktop_observe một lần với max_size [900,600]. Chỉ khi thấy nút TEST ở chính giữa màn hình thử, dùng desktop_act click trái một lần tại tâm với target.point x=0.5 y=0.5, count=1 theo schema, dùng envelope từ quan sát. Không có nút thì dừng. Sau đó session_stop. Không lặp, không thao tác gì khác, không dùng shell.'
      : 'Kiểm tra trạng thái DeskDive bằng session_status một lần và báo lại ngắn gọn. Chỉ dùng công cụ này. Không chụp màn hình, không thao tác chuột hay bàn phím, không chạy lệnh.',
  )
  await prompt.press('Enter')
  if (attended)
    await app.evaluate(async ({ BrowserWindow, screen }) => {
      if (screen.getAllDisplays().length !== 1) throw Error('One disposable screen required')
      const fixture = new BrowserWindow({
        frame: false,
        fullscreen: true,
        alwaysOnTop: true,
        webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true },
      })
      globalThis.ddFixture = fixture
      await fixture.loadURL(
        'data:text/html,' +
          encodeURIComponent(
            '<body style="background:#151821;color:white;display:grid;place-items:center;margin:0"><button style="background:#318060;color:white;width:40vw;height:28vh;font-size:64px;border-radius:32px" onclick="document.title=\'hit\';this.textContent=\'OK\'">TEST</button></body>',
          ),
      )
      fixture.focus()
    })
  const approvals = new Set()
  for (let i = 0; i < 110; i++) {
    await w.waitForTimeout(1000)
    const events = await w.evaluate(() => window.statusEvents)
    if (events.some((e) => e.status)) break
    if (await w.locator('.approve').isVisible()) {
      const { tool, input, requestId } = await w.evaluate(() => window.ddApproval)
      if (approvals.has(requestId)) continue
      approvals.add(requestId)
      const name = tool.split('__').at(-1)
      console.log('approval', name)
      assert(tool.startsWith('mcp__deskdive__'))
      if (!attended) assert.equal(name, 'session_status')
      else {
        assert(['session_status', 'desktop_observe', 'desktop_act', 'session_stop'].includes(name))
        assert.equal(events.filter((e) => e.approval === tool).length, 1)
        if (name === 'desktop_observe' || name === 'desktop_act') {
          assert(
            await app.evaluate(
              () =>
                globalThis.ddFixture.isVisible() &&
                globalThis.ddFixture.isFullScreen() &&
                globalThis.ddFixture.isAlwaysOnTop(),
            ),
          )
          if (name === 'desktop_act') {
            assert(!input.update)
            assert.deepEqual(input.action, {
              click: { button: 'left', target: { point: { x: 0.5, y: 0.5 } }, count: 1 },
            })
          }
        }
      }
      await w.locator('.approve').getByText('Allow once', { exact: true }).click()
    }
  }
  const events = await w.evaluate(() => window.statusEvents)
  console.log(JSON.stringify(events))
  if (attended) {
    const hit = await app.evaluate(() => globalThis.ddFixture.getTitle() === 'hit')
    console.log('fixture clicked', hit)
    await app.evaluate(() => globalThis.ddFixture.destroy())
    assert(hit)
    for (const name of ['desktop_observe', 'desktop_act', 'session_stop']) {
      const id = events.find((e) => e.tool === 'mcp__deskdive__' + name)?.id
      assert(id && events.some((e) => e.result === id && !e.failed))
    }
  }
  await w.screenshot({ path: '.test/desk-live.png' })
  assert(events.some((e) => e.tools?.length === 6))
  assert(events.some((e) => e.status === 'done'))
  const call = events.find((e) => e.tool === 'mcp__deskdive__session_status')
  assert(call && events.some((e) => e.result === call.id && !e.failed))
  assert.equal(await w.evaluate(() => window.base.desktopStatus()), null)
  console.log('PASS DeskDive tools, real session_status and release')
} finally {
  await app.close()
}
