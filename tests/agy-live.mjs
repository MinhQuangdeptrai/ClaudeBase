import { _electron as electron } from 'playwright-core'
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
const [exe, model] = process.argv.slice(2)
assert(exe, 'Pass a Windows app. This submits live prompts.')
const restore = process.env.CB_RESTORE
const base = restore || (await mkdtemp(join(tmpdir(), 'cb-agy18-'))),
  cwd = join(base, 'Orbit'),
  second = join(base, 'Atlas'),
  user = join(base, 'user')
const code = restore ? await readFile(join(cwd, 'seed.txt'), 'utf8') : randomBytes(5).toString('hex')
if (!restore) {
  for (const d of [cwd, second, user]) await mkdir(d)
  await writeFile(join(cwd, 'seed.txt'), code)
  await writeFile(
    join(user, 'preferences.json'),
    JSON.stringify({ cwd, roots: [cwd, second], model, selected: {}, interrupted: {}, theme: 'deep' }),
  )
}
let app, w
const start = async () => {
  app = await electron.launch({ executablePath: resolve(exe), args: ['--user-data-dir=' + user] })
  w = await app.firstWindow()
  w.setDefaultTimeout(18000)
  w.on('pageerror', (e) => console.log('UI error', e.name))
  await w.getByTitle('New AGY session').waitFor()
  await w.evaluate(() => {
    window.stats = []
    window.base.onAgy((e) => {
      window.stats.push([e.type, e.type === 'model' ? e.text : e.text.length, Date.now()])
    })
  })
}
const memory = async (label) =>
  console.log(
    label,
    Math.round(
      await app.evaluate(
        ({ app }) => app.getAppMetrics().reduce((a, p) => a + p.memory.workingSetSize, 0) / 1024,
      ),
    ),
  )
const send = async (message) => {
  const box = w.getByLabel('AGY prompt')
  await box.fill(message)
  await box.press('Enter')
  await w.getByTitle('Stop AGY').waitFor()
}
try {
  if (!restore) {
    await start()
    await w.getByTitle('New AGY session').click()
    await w.getByRole('button', { name: 'Models', exact: true }).click()
    await w.locator('.agyDock option').nth(1).waitFor({ state: 'attached' })
    console.log('discovered models', (await w.locator('.agyDock option').count()) - 1)
    await memory('idle')
    await send(
      'Read seed.txt in this folder and tell me the exact value it contains. Use only file reading, no commands.',
    )
    await memory('active')
    for (let i = 0; i < 90; i++) {
      await w.waitForTimeout(1000)
      if (await w.locator('.agyPermit').count()) {
        const detail = await w.locator('.agyPermit pre').innerText()
        if (
          detail.includes('seed.txt') &&
          /read|view_file/i.test(detail) &&
          !/shell|run_command/i.test(detail)
        )
          await w.locator('.agyPermit').getByText('Allow once').click()
        else throw Error('Unexpected tool approval')
      }
      if (!(await w.getByTitle('Stop AGY').count())) break
    }
    const rows = await w.evaluate(() => window.stats)
    console.log('events', rows.slice(0, 8), 'chunks', rows.length)
    assert((await w.locator('.agyHistory').innerText()).includes(code))
    console.log('PASS AGY real read')
    for (let i = 0; i < 5; i++) {
      await w.getByText('← Claude Code', { exact: true }).click()
      await w.locator('.agyList .row').last().click()
    }
    await memory('after switches')
    await app.close()
  }
  await start()
  await w.locator('.agyList .row').nth(1).click()
  await w.locator('.agyHistory').filter({ hasText: code }).waitFor()
  console.log('PASS native restore')
  await w.getByTitle('Stop AGY').waitFor({ state: 'hidden' })
  await w.locator('.agyMain').getByText('Native CLI').click()
  await w.locator('.agyMain .xterm').waitFor()
  await w.locator('.agyMain').getByText('View Chat').click()
  await w.locator('.agyMain .runtimeNotice').waitFor()
  console.log('PASS native view lock')
} finally {
  if (w && !w.isClosed()) {
    const issue = await w.locator('.agyIssue').allInnerTexts()
    if (issue.length) console.log(issue.map((t) => t.replace(/[A-Z]:.*/gi, '[path]')))
  }
  await app?.close()
}
