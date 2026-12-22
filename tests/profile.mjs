import { _electron as electron } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const [exe, out] = process.argv.slice(2)
const root = await mkdtemp(join(tmpdir(), 'ClaudeBase-profile-')),
  user = join(root, 'profile'),
  cwd = join(root, 'Orbit'),
  cfg = join(root, 'cfg')
const target = join(cfg, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'))
for (const dir of [target, user, cwd]) await mkdir(dir, { recursive: true })
execFileSync('git', ['init', '-b', 'main', '-q'], { cwd, windowsHide: true })
const sessionId = randomUUID()
let previous = null
const history = Array.from({ length: 1200 }, (_, i) => {
  const uuid = randomUUID(),
    type = i % 2 ? 'assistant' : 'user'
  const text =
    i % 2
      ? '### Section ' +
        i +
        '\n\n| File | Status |\n|---|---|\n' +
        Array.from({ length: i === 1199 ? 140 : 4 }, (_, k) => '| file' + k + '.ts | **Verified** |').join(
          '\n',
        ) +
        '\n\n\x60\x60\x60ts\nconst size = ' +
        i +
        '\n\x60\x60\x60'
      : 'Message ' + i
  const msg = {
    cwd,
    sessionId,
    uuid,
    type,
    timestamp: new Date(Date.now() - 50000 + i).toISOString(),
    isSidechain: false,
    parentUuid: previous,
    message: { role: type, content: type === 'user' ? text : [{ type: 'text', text }] },
  }
  previous = uuid
  return JSON.stringify(msg)
})
await writeFile(join(target, sessionId + '.jsonl'), history.join('\n') + '\n')
await writeFile(
  join(user, 'preferences.json'),
  JSON.stringify({ roots: [cwd], cwd, selected: {}, interrupted: {}, theme: 'dark', model: '' }),
)
const app = await electron.launch({
  executablePath: resolve(exe),
  args: ['--user-data-dir=' + user],
  env: {
    ...process.env,
    CLAUDE_CONFIG_DIR: cfg,
    DISABLE_AUTOUPDATER: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  },
})
const w = await app.firstWindow()
w.setDefaultTimeout(10000)
const stats = () =>
  app.evaluate(({ app }) => {
    const ps = app.getAppMetrics()
    const cpu = (rows) => +rows.reduce((s, p) => s + p.cpu.percentCPUUsage, 0).toFixed(3)
    return {
      cpu: cpu(ps),
      gpuProcessCPU: cpu(ps.filter((p) => p.type === 'GPU')),
      MiB: Math.round(ps.reduce((s, p) => s + p.memory.workingSetSize, 0) / 1024),
    }
  })
const report = {}
try {
  await w.locator('.clawd canvas').waitFor()
  const measure = async () => {
    await w.waitForTimeout(900)
    await stats()
    await w.waitForTimeout(2400)
    return stats()
  }
  report.motion = await measure()
  await w.emulateMedia({ reducedMotion: 'reduce' })
  report.still = await measure()
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize())
  report.minimized = await measure()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].restore())
  await w.locator('nav').getByText('Message 0', { exact: true }).click()
  await w.locator('.prose h3').filter({ hasText: 'Section 1199' }).waitFor()
  assert.equal(await w.locator('.prose table').last().locator('tbody tr').count(), 140)
  await w.waitForTimeout(500)
  report.scroll = await w.evaluate(async () => {
    const view = document.querySelector('.messages'),
      times = []
    for (let i = 0; i <= 180; i++) {
      times.push(await new Promise((r) => requestAnimationFrame(r)))
      view.scrollTop = ((view.scrollHeight - view.clientHeight) * Math.abs(90 - i)) / 90
    }
    const gaps = times
      .slice(1)
      .map((v, i) => v - times[i])
      .sort((a, b) => a - b)
    return {
      frames: gaps.length,
      fps: +(180000 / (times.at(-1) - times[0])).toFixed(1),
      p95ms: +gaps[170].toFixed(2),
      over17ms: gaps.filter((t) => t > 17).length,
    }
  })
  await w.getByTitle('Open in panel').click()
  await w.locator('.panelmenu button').filter({ hasText: 'Files' }).click()
  await w.locator('.file-tree').waitFor()
  await w.waitForTimeout(600)
  const times = []
  for (let i = 0; i < 4; i++) {
    const name = 'check' + i + '.ts'
    const a = Date.now()
    await writeFile(join(cwd, name), 'const test = true\n')
    await w
      .locator('.file-entry[data-file="' + name + '"] .treeStats')
      .filter({ hasText: /\+1/ })
      .waitFor()
    times.push(Date.now() - a)
  }
  report.gitMs = times
  const a = Date.now()
  await mkdir(join(cwd, 'generated'))
  for (let j = 0; j < 14; j++)
    await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        writeFile(join(cwd, 'generated', 'item-' + (j * 50 + i) + '.txt'), 'generated\n'),
      ),
    )
  await writeFile(join(cwd, 'outside.txt'), 'external\n')
  await w.locator('.file-entry[data-file="outside.txt"]').waitFor()
  report.burstMs = Date.now() - a
  console.log(report)
  await writeFile(out, JSON.stringify(report, null, 2) + '\n')
} finally {
  await app.close()
  await rm(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 })
}
