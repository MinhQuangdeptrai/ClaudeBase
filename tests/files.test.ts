import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile, link, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { listFiles, previewFile } from '../src/files.js'

async function temporary(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'cb files '))
  t.after(() => rm(root, { recursive: true, force: true }))
  const cwd = join(root, 'project')
  await mkdir(cwd)
  return { root, cwd }
}

test('file browser lists one level at a time with Unicode paths and redacted previews', async (t) => {
  const { cwd } = await temporary(t)
  await mkdir(join(cwd, '.git'))
  await mkdir(join(cwd, 'project notes'))
  await writeFile(join(cwd, 'a20.ts'), '')
  await writeFile(join(cwd, 'a3.ts'), '')
  await writeFile(join(cwd, 'project notes', 'tiếng Việt.md'), 'hello 東京\nAPI_KEY=should_hide')
  const top = await listFiles(cwd, '')
  assert.deepEqual(
    top.items.map((d) => d.name),
    ['project notes', 'a3.ts', 'a20.ts'],
  )
  assert.equal(top.truncated, false)
  const child = await listFiles(cwd, 'project notes')
  assert.deepEqual(child.items, [
    { name: 'tiếng Việt.md', path: 'project notes/tiếng Việt.md', directory: false },
  ])
  const preview = await previewFile(cwd, child.items[0].path)
  assert.match(preview.text, /hello 東京/)
  assert.doesNotMatch(preview.text, /should_hide/)
  assert.match(preview.text, /\[redacted\]/)
})

test('directory traversal, links, device paths and stream names stay inaccessible', async (t) => {
  const { root, cwd } = await temporary(t)
  const privateDir = join(root, 'outside')
  await mkdir(privateDir)
  await writeFile(join(privateDir, 'test'), 'private')
  await symlink(privateDir, join(cwd, 'link'), 'junction')
  await link(join(privateDir, 'test'), join(cwd, 'linked'))
  assert.deepEqual(
    (await listFiles(cwd, '')).items.map((e) => e.name),
    ['linked'],
  )
  for (const path of [
    'link',
    '../outside',
    './',
    '..\\outside',
    'NUL',
    'a:stream',
    '.git',
    'C:\\',
    '\\\\server\\share',
    privateDir,
  ]) {
    await assert.rejects(listFiles(cwd, path))
    await assert.rejects(previewFile(cwd, path + '/test'))
  }
  assert.equal((await previewFile(cwd, 'linked')).text, '')
})

test('private files are withheld and preview reads stay bounded', async (t) => {
  const { cwd } = await temporary(t)
  await mkdir(join(cwd, '.claude'))
  for (const file of [
    '.claude/settings.local.json',
    '.env.local',
    'credentials.json',
    '.mcp.json',
    'id_ed25519',
    'server.key',
  ]) {
    await writeFile(join(cwd, file), 'private')
    const result = await previewFile(cwd, file)
    assert.match(result.note || '', /Private/)
    assert.equal(result.text, '')
  }
  await writeFile(join(cwd, 'binary'), Buffer.from([0, 255]))
  await writeFile(join(cwd, 'empty'), '')
  await writeFile(join(cwd, 'big'), 'x'.repeat(256 * 1024 + 1))
  assert.match((await previewFile(cwd, 'binary')).note || '', /UTF-8/)
  assert.match((await previewFile(cwd, 'empty')).note || '', /empty/)
  assert.match((await previewFile(cwd, 'big')).note || '', /limit/)
})
