// Attended, real CLI test. Approve only the isolated workspace in the native dialog.
import { _electron as electron } from 'playwright-core'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const [exe, model] = process.argv.slice(2)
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
  await w.getByText('Connect DeskDive', { exact: true }).waitFor()
  assert.equal(await w.evaluate(() => window.base.desktopStatus()), null)
  await w.screenshot({ path: '.test/desk-panel.png' })
  console.log('Confirm next turn for DesktopCheck')
  await w.getByText('Connect DeskDive', { exact: true }).click()
  await w.locator('.deskShortcut').filter({ hasText: 'Ready' }).waitFor({ timeout: 120000 })
  await w.evaluate(() => {
    window.statusEvents = []
    window.base.onEvent((e) => {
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
    'Kiểm tra trạng thái DeskDive bằng session_status một lần và báo lại ngắn gọn. Chỉ dùng công cụ này. Không chụp màn hình, không thao tác chuột hay bàn phím, không chạy lệnh.',
  )
  await prompt.press('Enter')
  for (let i = 0; i < 110; i++) {
    await w.waitForTimeout(1000)
    const events = await w.evaluate(() => window.statusEvents)
    if (events.some((e) => e.status)) break
    if (await w.locator('.approve').isVisible()) {
      assert.equal(events.filter((e) => e.approval).at(-1)?.approval, 'mcp__deskdive__session_status')
      await w.locator('.approve').getByText('Allow once', { exact: true }).click()
    }
  }
  const events = await w.evaluate(() => window.statusEvents)
  console.log(JSON.stringify(events))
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
