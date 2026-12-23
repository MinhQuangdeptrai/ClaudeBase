import { _electron as electron } from 'playwright-core'
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const [exe, model] = process.argv.slice(2)
assert(exe && model, 'Requires packaged executable and exact live model. Up to 3 prompts.')
const base = await mkdtemp(join(tmpdir(), 'cb-readers18-')),
  cwd = join(base, 'ReaderCheck'),
  user = join(base, 'profile')
for (const d of [cwd, user]) await mkdir(d)
await writeFile(
  join(user, 'preferences.json'),
  JSON.stringify({ cwd, roots: [cwd], model, theme: 'deep', selected: {}, interrupted: {} }),
)
await writeFile(join(cwd, 'sum.lua'), 'return 7 + 3\n')
const launch = () => electron.launch({ executablePath: resolve(exe), args: ['--user-data-dir=' + user] })
let app = await launch()
try {
  let w = await app.firstWindow()
  w.setDefaultTimeout(12000)
  const prompt = () => w.getByLabel('Prompt', { exact: true })
  await prompt().waitFor()
  await w.evaluate(() => {
    window.events = []
    window.base.onEvent((e) => {
      if (['init', 'end', 'delta'].includes(e.type))
        window.events.push({ id: e.id, type: e.type, status: e.status, mode: e.permission, at: Date.now() })
    })
  })
  const send = async (t) => {
    await prompt().fill(t)
    await prompt().press('Enter')
  }
  const view = async (name) => {
    await w.locator('.sessionTab.selected').click({ button: 'right' })
    await w.locator('.viewMenu').getByRole('button', { name, exact: true }).click()
  }
  await send(
    'Đọc sum.lua, sửa biểu thức thành kết quả số học tương ứng rồi đọc lại để kiểm tra. Chỉ xử lý file này.',
  )
  await w.getByTitle('Stop turn (Esc)').waitFor()
  await view('Native CLI')
  await w.locator('.runtimeNotice').filter({ hasText: 'Live SDK events' }).waitFor()
  await view('Chat')
  await send('/btw Tính 17 cộng 8, trả lời gọn.')
  await w.getByTitle('Stop Side Chat').waitFor()
  await w.getByTitle('Stop Side Chat').click()
  await w.getByTitle('Close Side Chat', { exact: true }).click()
  await w.locator('.managerButton').click()
  await send('Tính tổng 312 và 49, trả lời ngắn gọn, không dùng công cụ.')
  await w.getByTitle('Stop turn (Esc)').waitFor()
  await w.waitForFunction(() => window.events.filter((e) => e.type === 'end').length >= 3, null, {
    timeout: 95000,
  })
  assert.match(await w.locator('.conversation .prose').last().innerText(), /361/)
  const rows = await w.evaluate(() => window.events)
  const ids = new Set(rows.map((r) => r.id))
  assert.equal(ids.size, 3)
  assert.equal(rows.filter((r) => r.status === 'stopped').length, 1)
  assert.equal(rows.filter((r) => r.status === 'done').length, 2)
  const foreground = rows.find((r) => r.mode === 'bypassPermissions')
  const manager = rows.find(
    (r) => r.mode === 'default' && rows.some((t) => t.id === r.id && t.status === 'done'),
  )
  assert(manager.at < rows.find((r) => r.id === foreground.id && r.status === 'done').at)
  assert.match(await readFile(join(cwd, 'sum.lua'), 'utf8'), /return\s+10/)
  console.log('PASS concurrent reader, independent cancellation, active switch and file')
  await w.locator('.sessionTab').filter({ hasText: 'sum.lua' }).first().locator('.truncate').click()
  await prompt().waitFor()
  await view('Native CLI')
  await w.locator('.conversation .xterm').waitFor()
  await view('Chat')
  await w.locator('.runtimeNotice').filter({ hasText: 'Native CLI owns input' }).waitFor()
  await view('Native CLI')
  await w.locator('.conversation .xterm').waitFor()
  console.log('PASS ConPTY retains ownership through hidden view')
} finally {
  const w = app.windows()[0]
  if (w)
    console.log(
      await w.evaluate(() =>
        window.events?.map((e) => [e.type, e.mode || e.status, e.at - window.events[0].at]),
      ),
    )
  await app.close()
}
