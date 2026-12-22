import { _electron as electron } from 'playwright-core'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const base = await mkdtemp(join(tmpdir(), 'cb-idle-')),
  cwd = join(base, 'Scratch'),
  user = join(base, 'user')
for (const dir of [cwd, user]) await mkdir(dir)
await writeFile(
  join(user, 'preferences.json'),
  JSON.stringify({ cwd, roots: [cwd], selected: {}, interrupted: {}, theme: 'deep', model: '' }),
)
for (const run of ['fresh', 'warm']) {
  const start = Date.now()
  const app = await electron.launch({
    executablePath: resolve(process.argv[2]),
    args: ['--user-data-dir=' + user],
    env: { ...process.env, CLAUDE_CONFIG_DIR: user, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
  })
  try {
    const w = await app.firstWindow()
    w.setDefaultTimeout(10000)
    const errors = []
    w.on('pageerror', () => errors.push('pageerror'))
    await w.getByLabel('Prompt', { exact: true }).waitFor()
    const startup = Date.now() - start
    await w.waitForTimeout(2500)
    await app.evaluate(({ app }) => app.getAppMetrics())
    await w.waitForTimeout(1500)
    const metrics = await app.evaluate(({ app }) =>
      app
        .getAppMetrics()
        .reduce(
          (a, p) => ({ cpu: a.cpu + p.cpu.percentCPUUsage, mib: a.mib + p.memory.workingSetSize / 1024 }),
          { cpu: 0, mib: 0 },
        ),
    )
    const latency = await w.evaluate(async () => {
      const t = performance.now()
      for (let i = 0; i < 100; i++) await window.base.ping()
      const ipc100 = performance.now() - t
      const frames = []
      for (let i = 0; i < 31; i++) frames.push(await new Promise((r) => requestAnimationFrame(r)))
      return {
        ipc100,
        frameP95: frames
          .slice(1)
          .map((n, i) => n - frames[i])
          .sort((a, b) => a - b)[28],
      }
    })
    console.log(JSON.stringify({ run, startup, ...metrics, ...latency }))
    const mode = w.getByTitle('Permission mode')
    assert.equal((await mode.innerText()).trim(), 'Full access')
    for (const name of ['Plan mode', 'Deny prompts', 'Full access']) {
      await mode.click()
      await w
        .getByRole('group', { name: 'Permissions' })
        .locator('.option')
        .filter({ hasText: name })
        .first()
        .click()
      assert.equal((await mode.innerText()).trim(), name)
    }
    await w.locator('aside .new').click()
    assert.equal((await mode.innerText()).trim(), 'Full access')
    assert.deepEqual(errors, [])
    console.log('PASS foreground mode selection and new chat')
  } finally {
    await app.close()
  }
}
await rm(base, { recursive: true, force: true, maxRetries: 5 })
