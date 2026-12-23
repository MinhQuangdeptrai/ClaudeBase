// Packaged regression only. Never send prompts or stand in for a CLI.
import { _electron as electron } from 'playwright-core'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import sharp from 'sharp'
const base = await mkdtemp(join(tmpdir(), 'cb20-check-'))
const cwd = join(base, 'Empty')
await mkdir(cwd)
const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' })
  res.end('<title>Local CB20</title>Disposable page')
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
try {
  for (const missing of [true, false]) {
    const user = join(base, missing ? 'missing' : 'working')
    await mkdir(user)
    await writeFile(
      join(user, 'preferences.json'),
      JSON.stringify({
        cwd,
        roots: [cwd],
        selected: {},
        interrupted: {},
        theme: 'deep',
        model: '',
        agyPath: missing ? join(user, 'missing', 'agy.exe') : '',
      }),
    )
    const app = await electron.launch({
      executablePath: resolve(process.argv[2]),
      args: ['--user-data-dir=' + user],
      env: { ...process.env, CLAUDE_CONFIG_DIR: user, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
    })
    try {
      const page = await app.firstWindow()
      page.setDefaultTimeout(18000)
      const prompt = page.getByLabel('Prompt', { exact: true })
      await prompt.fill('Unsent draft')
      const image = await sharp('src/mark.svg').png().toBuffer()
      await page
        .locator('.compose input[type=file]')
        .first()
        .setInputFiles([{ name: 'icon.png', mimeType: 'image/png', buffer: image }])
      await page.locator('.compose .thumb').waitFor()
      await page.getByRole('button', { name: 'Runtime · Claude Code' }).click()
      await page.getByRole('button', { name: 'Antigravity', exact: true }).click()
      if (missing) {
        await page
          .getByText(/AGY unavailable/)
          .first()
          .waitFor()
        assert.equal(await prompt.inputValue(), 'Unsent draft')
        await page.getByRole('button', { name: 'Runtime · Claude Code' }).waitFor()
        await page.locator('.compose .thumb').waitFor()
        console.log('Missing AGY executable, Claude tab and draft and image retained')
        continue
      }
      await page.getByRole('button', { name: 'Runtime · AGY' }).waitFor()
      assert.equal(await prompt.inputValue(), 'Unsent draft')
      await page.locator('.compose .thumb').waitFor()
      await page.getByRole('button', { name: 'Runtime · AGY' }).click()
      await page.locator('.runtimePicker button').filter({ hasText: 'Claude Code' }).click()
      await page.getByRole('button', { name: 'Runtime · Claude Code' }).waitFor()
      assert.equal(await prompt.inputValue(), 'Unsent draft')
      await page.locator('.compose .thumb').click()
      await page.locator('.preview').waitFor()
      await page.getByText('Remove image', { exact: true }).click()
      await prompt.fill('')
      console.log('Draft and image survive round trip; preview and removal')
      const open = async (name) => {
        const prior = performance.now()
        await page.getByTitle('Open in panel').click()
        await page.locator('.panelmenu button').filter({ hasText: name }).first().click()
        await page.locator('.paneltab.selected').filter({ hasText: name }).waitFor()
        console.log(name, Math.round(performance.now() - prior), 'ms for two clicks')
      }
      await open('Sub-agents')
      await page.locator('.agentPanel').waitFor()
      assert.equal(await page.locator('.agentPanel .agent').count(), 0)
      await open('Files')
      await open('Browser')
      const address = page.getByLabel('Website address')
      await address.fill('http://127.0.0.1:' + server.address().port + '/')
      await address.press('Enter')
      await page.locator('.webstatus').filter({ hasText: 'Local CB20' }).waitFor()
      assert.match(await page.locator('.webstatus').innerText(), /200/)
      console.log('Loopback browser loaded')
      await page.getByTitle('Close Browser', { exact: true }).click()
      await page.locator('.sessionTab.selected').click({ button: 'right' })
      await page.getByTitle('Open native Claude Code').click()
      await page.locator('.term-screen .xterm').waitFor()
      await page.getByTitle('Keep Native CLI running').click()
      await page.getByText('Return to Native CLI', { exact: true }).click()
      await page.locator('.term-screen .xterm').waitFor()
      console.log('Native terminal and read-only chat round trip')
    } finally {
      await app.close()
    }
  }
} finally {
  server.close()
}
