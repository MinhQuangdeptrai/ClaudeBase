import { _electron as electron } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { mkdir, mkdtemp, rename, rm, writeFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
const root = await mkdtemp(join(tmpdir(), 'CB-live-'))
const user = join(root, 'config'),
  cwd = join(root, 'Orbit'),
  second = join(root, 'Atlas')
for (const p of [user, cwd, second, join(cwd, 'docs')]) await mkdir(p)
const git = (...args) => execFileSync('git', args, { cwd, windowsHide: true })
const write = (file, data) => writeFile(join(cwd, file), data)
git('init', '-q', '-b', 'main')
await write('docs/notes.txt', 'first\nsecond\n')
await write('gone.txt', 'one\ntwo\n')
await write('old.txt', 'move me\n')
await write('clean.txt', 'untouched')
git('add', '.')
git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'seed')
await writeFile(
  join(user, 'preferences.json'),
  JSON.stringify({ roots: [cwd, second], cwd, selected: {}, interrupted: {}, theme: 'dark', model: '' }),
)
const app = await electron.launch({
  executablePath: resolve(process.argv[2]),
  args: ['--user-data-dir=' + user],
  env: { ...process.env, CLAUDE_CONFIG_DIR: user, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
})
const w = await app.firstWindow()
try {
  w.setDefaultTimeout(6000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const open = async () => {
    await w.getByTitle('Open in panel').click()
    await w.locator('.panelmenu button').filter({ hasText: 'Files' }).click()
  }
  const entry = (name) => w.locator('.file-entry[data-file="' + name + '"]:visible')
  const stats = (name, pattern) => entry(name).locator('.treeStats').filter({ hasText: pattern }).waitFor()
  const preview = (text) => w.locator('.file-preview:visible pre').filter({ hasText: text }).waitFor()
  await open()
  await entry('docs').click()
  await entry('docs/notes.txt').click()
  await preview('first')
  await w.evaluate(() => {
    window.batches = []
    window.base.onFiles((batch) => window.batches.push(batch))
  })
  await write('docs/notes.txt', 'first\nupdated\nthird\n')
  await preview('updated')
  await stats('docs/notes.txt', /M.*\+2.*−1/)
  await entry('docs').click()
  await stats('docs', /\+2.*−1/)
  await entry('docs').click()
  await write('.save-temp', 'first\natomic\nthird\n')
  await rename(join(cwd, '.save-temp'), join(cwd, 'docs/notes.txt'))
  await preview('atomic')
  await unlink(join(cwd, 'gone.txt'))
  await write('new.txt', 'one\ntwo\nthree')
  await write('icon.bin', Buffer.from([0, 1, 2, 0]))
  git('mv', 'old.txt', 'changed.txt')
  await stats('new.txt', /U.*\+3/)
  await stats('gone.txt', /D.*−2/)
  await stats('icon.bin', /Binary/)
  await stats('changed.txt', /R/)
  assert.equal(await entry('clean.txt').locator('.treeStats').count(), 0)
  await w.screenshot({ path: '.test/live-files.png' })
  await rename(join(cwd, 'docs'), join(cwd, 'manual'))
  await entry('manual/notes.txt').waitFor()
  await w.locator('.file-preview[data-file="manual/notes.txt"]').waitFor()
  await rename(join(cwd, 'manual/notes.txt'), join(cwd, 'moved.txt'))
  await w.locator('.file-preview[data-file="moved.txt"]').waitFor()
  await write('moved.txt', 'moved and updated')
  await preview('moved and updated')
  await Promise.all(Array.from({ length: 65 }, (_, i) => write('row' + i + '.txt', 'test\n')))
  await stats('row64.txt', /U.*\+1/)
  await w.locator('.file-tree:visible').evaluate((el) => (el.scrollTop = 360))
  await write('zz-last.txt', 'end')
  await stats('zz-last.txt', /\+1/)
  assert.equal(await w.locator('.file-tree:visible').evaluate((el) => el.scrollTop), 360)
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await w.waitForTimeout(800)
  await w.evaluate(() => window.base.diagnostics())
  const count = await w.evaluate(() => window.batches.length)
  await w.waitForTimeout(3000)
  assert.equal(await w.evaluate(() => window.batches.length), count)
  const idle = await w.evaluate(() => window.base.diagnostics())
  console.log('batches', count, 'idle metrics with motion reduced', idle)
  if (process.argv[3])
    await writeFile(
      process.argv[3],
      JSON.stringify({ batches: count, secondsIdle: 3, reducedMotion: true, idle }, null, 2) + '\n',
    )
  await w.locator('.roots').getByText('Atlas').click()
  await w.locator('.bar').getByTitle('Atlas', { exact: true }).waitFor()
  await open()
  await w.locator('.file-tree:visible').waitFor()
  await write('inactive.txt', 'inactive')
  await writeFile(join(second, 'atlas.txt'), 'other')
  await entry('atlas.txt').waitFor()
  assert.equal(await entry('inactive.txt').count(), 0)
  assert.equal(await entry('atlas.txt').locator('.treeStats').count(), 0)
  assert.equal(
    await w.evaluate(
      (cwd) => window.batches.some((b) => b.cwd === cwd && b.paths.includes('inactive.txt')),
      cwd,
    ),
    false,
  )
  await w.locator('.roots').getByText('Orbit').click()
  await open()
  await entry('inactive.txt').waitFor()
  await preview('moved and updated')
  await w.getByTitle('Close Files', { exact: true }).click()
  await w.waitForTimeout(400)
  await write('closed.txt', 'after closing')
  await w.waitForTimeout(500)
  assert.equal(await w.evaluate(() => window.batches.some((b) => b.paths.includes('closed.txt'))), false)
  assert.deepEqual(errors, [])
  console.log(
    'PASS live files, git, atomic saves, directory rename, movement, scrolling, non-Git, watcher disposal',
  )
} catch (e) {
  console.log(await w.evaluate(() => window.batches?.slice(-4)))
  await w.screenshot({ path: '.test/files-error.png' })
  throw e
} finally {
  await app.close()
  await rm(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 })
}
