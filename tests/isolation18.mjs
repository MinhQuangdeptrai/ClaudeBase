import { _electron as electron } from 'playwright-core'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
const [exe, model, direction] = process.argv.slice(2)
assert(
  exe && model && ['stop-agy', 'stop-claude'].includes(direction),
  'Live test, one prompt on each runtime',
)
const base = await mkdtemp(join(tmpdir(), 'cb-mix18-')),
  cwd = join(base, 'Orbit'),
  other = join(base, 'Atlas'),
  user = join(base, 'user')
for (const d of [cwd, other, user]) await mkdir(d)
const codes = [randomBytes(5).toString('hex'), randomBytes(5).toString('hex')]
await writeFile(join(cwd, 'seed.txt'), codes[0])
await writeFile(join(other, 'seed.txt'), codes[1])
await writeFile(
  join(user, 'preferences.json'),
  JSON.stringify({ cwd, roots: [cwd, other], model, selected: {}, interrupted: {}, theme: 'deep' }),
)
const app = await electron.launch({ executablePath: resolve(exe), args: ['--user-data-dir=' + user] })
const memory = async (label) =>
  console.log(
    label,
    Math.round(
      await app.evaluate(
        ({ app }) => app.getAppMetrics().reduce((a, p) => a + p.memory.workingSetSize, 0) / 1024,
      ),
    ),
  )
const w = await app.firstWindow()
w.setDefaultTimeout(15000)
try {
  const ask = async (label) => {
    const box = w.getByLabel(label, { exact: true })
    await box.fill(
      'Read seed.txt in the current folder and report its exact contents. Use file reading only, no commands.',
    )
    await box.press('Enter')
  }
  await w.getByLabel('Prompt', { exact: true }).waitFor()
  await w.evaluate(() => {
    window.stats = []
    window.base.onAgy((e) => window.stats.push(['agy', e.type, Date.now(), e.id]))
    window.base.onEvent((e) => {
      if (['init', 'end', 'delta'].includes(e.type))
        window.stats.push(['claude', e.status || e.type, Date.now(), e.id])
    })
  })
  const project = async (name) => {
    await w.locator('.roots .folderLine').getByText(name, { exact: true }).click()
    await w.locator('.roots .selected').getByText(name, { exact: true }).waitFor()
  }
  const claude = async () => {
    await ask('Prompt')
    await w.waitForFunction(() => window.stats.some((e) => e[1] === 'init'))
  }
  const agy = async () => {
    await project('Atlas')
    await w.getByTitle('New AGY session').click()
    await ask('AGY prompt')
    await w.waitForFunction(() => window.stats.some((e) => e[1] === 'ready'))
  }
  if (direction === 'stop-agy') {
    await claude()
    await agy()
    await memory('both')
    await w.getByTitle('Stop AGY').click()
    await w.locator('.agyMain header').filter({ hasText: 'stopped' }).waitFor()
    await memory('after stop')
    await w.getByTitle('Close AGY view').click()
    await project('Orbit')
    await w.waitForFunction(() => window.stats.some((e) => e[1] === 'done'), null, { timeout: 75000 })
    const result = await w.locator('.conversation').innerText()
    assert(result.includes(codes[0]) && !result.includes(codes[1]))
  } else {
    await agy()
    await project('Orbit')
    await claude()
    await memory('both')
    await w.getByTitle('Stop turn (Esc)').click()
    await w.waitForFunction(() => window.stats.some((e) => e[1] === 'stopped'))
    await memory('after stop')
    await project('Atlas')
    await w.locator('.agyList .row').last().click()
    await w.locator('.agyMain header').filter({ hasText: 'done' }).waitFor({ timeout: 75000 })
    const result = await w.locator('.agyHistory').innerText()
    assert(result.includes(codes[1]) && !result.includes(codes[0]))
  }
  const rows = await w.evaluate(() => window.stats)
  assert.equal(new Set(rows.map((e) => e[3])).size, 2)
  console.log('PASS', direction)
} finally {
  const rows = await w.evaluate(() => window.stats || [])
  console.log(rows.slice(0, 12).map((e) => [e[0], e[1], e[2] - rows[0][2]]))
  await app.close()
}
