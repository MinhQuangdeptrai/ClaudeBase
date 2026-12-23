// No CLI prompts, screenshots or desktop authorizations.
import { _electron as electron } from 'playwright-core'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const root = await mkdtemp(join(tmpdir(), 'cb-preflight18-')),
  user = join(root, 'user'),
  cwd = join(root, 'Empty')
for (const path of [user, cwd]) await mkdir(path)
await writeFile(
  join(user, 'preferences.json'),
  JSON.stringify({ cwd, roots: [cwd], selected: {}, interrupted: {}, theme: 'deep', model: '' }),
)
const app = await electron.launch({
  executablePath: resolve(process.argv[2]),
  args: ['--user-data-dir=' + user],
  env: { ...process.env, CLAUDE_CONFIG_DIR: user, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(15000)
  await w.getByTitle('DeskDive · Computer Use').click()
  const panel = w.locator('.computer')
  await panel.getByText('Configured · bundled binary verified', { exact: true }).waitFor()
  assert.equal(await panel.getByRole('status').innerText(), 'Disconnected')
  assert.equal(await panel.getByRole('button', { name: 'Authorize DeskDive' }).count(), 1)
  assert.equal(await panel.getByText(/^(Ready.*|Connected|Disconnect)$/i).count(), 0)
  assert.equal(await w.evaluate(() => window.base.desktopStatus()), null)
  console.log('PASS verified DeskDive binary, disconnected, no misleading buttons')
  const clawd = w.locator('.clawd canvas')
  const checkClawd = process.argv.includes('--clawd')
  if (checkClawd) {
    await clawd.waitFor()
    await w.waitForFunction(() => {
      const canvas = document.querySelector('.clawd canvas')
      return canvas
        ?.getContext('2d')
        .getImageData(0, 0, 48, 40)
        .data.some((v, i) => i % 4 === 3 && v > 0)
    })
  }
  await w.getByTitle('Hide sidebar').click()
  await w.getByTitle('Switch to AGY').click()
  await w
    .locator('.agyMain header b')
    .filter({ hasText: /AGY \d+\.\d+\.\d+/ })
    .waitFor()
  await w.getByLabel('AGY prompt').waitFor()
  assert.equal(await panel.isVisible(), false)
  assert.equal(await w.getByTitle('DeskDive · Computer Use').isVisible(), false)
  assert.equal(await w.locator('.agyMain .agyPermit').count(), 0)
  assert.equal((await w.evaluate(() => window.base.diagnostics())).cli, 0)
  console.log('PASS AGY detection without writer or inherited desktop control')
  await w.getByLabel('AGY prompt').fill('Unsent draft')
  await w.getByRole('button', { name: '← Claude Code', exact: true }).click()
  if (checkClawd) await clawd.waitFor()
  await w.getByTitle('Switch to AGY').click()
  assert.equal(await w.getByLabel('AGY prompt').inputValue(), 'Unsent draft')
  console.log('PASS AGY switch with sidebar collapsed and preserved draft')
  if (checkClawd) console.log('PASS local Clawd frames render before and after switching runtimes')
} finally {
  await app.close()
}
