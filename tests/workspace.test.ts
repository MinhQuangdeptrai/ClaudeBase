import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, symlink, rm, readFile, appendFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { build } from 'esbuild'
import { diff, git, history, rename, resolveFile, sessions } from '../src/workspace.js'
import { diffRows } from '../src/diffRows.js'
import { entries, containsText } from '../src/entries.js'
import { redact } from '../src/redact.js'

async function temporary(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'claudebase-ws-'))
  t.after(() => rm(root, { force: true, recursive: true }))
  return root
}

test('native SDK lists and renames fixtures, separates projects and reconstructs pages', async (t) => {
  const root = await temporary(t)
  const previous = process.env.CLAUDE_CONFIG_DIR
  process.env.CLAUDE_CONFIG_DIR = join(root, 'config')
  t.after(() => {
    if (previous === undefined) delete process.env.CLAUDE_CONFIG_DIR
    else process.env.CLAUDE_CONFIG_DIR = previous
  })
  const cwd = join(root, 'one project')
  const other = join(root, 'two')
  const collision = join(root, 'one-project')
  for (const path of [cwd, other, collision]) await mkdir(path)
  const dir = join(process.env.CLAUDE_CONFIG_DIR, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'))
  await mkdir(dir, { recursive: true })
  const id = randomUUID()
  const transcript = join(dir, id + '.jsonl')
  let prev: string | null = null
  const lines =
    Array.from({ length: 150 }, (_, index) => {
      const type = index % 2 ? 'assistant' : 'user'
      const uuid = randomUUID()
      const text = 'Message ' + index + (index === 61 ? ' 你好 🪷' : '')
      const row = {
        cwd,
        type,
        sessionId: id,
        uuid,
        parentUuid: prev,
        isSidechain: false,
        timestamp: new Date(1700000000000 + index).toISOString(),
        message: { role: type, content: type === 'user' ? text : [{ type: 'text', text }] },
      }
      prev = uuid
      return JSON.stringify(row)
    }).join('\n') + '\n'
  await writeFile(transcript, lines)
  assert.equal((await sessions(cwd))[0]?.id, id)
  assert.equal((await sessions(cwd, '你好 🪷'))[0]?.id, id)
  assert.deepEqual(await sessions(cwd, 'absent'), [])
  assert.deepEqual(await sessions(other), [])
  assert.deepEqual(await sessions(collision), [])
  await assert.rejects(history(other, id, 0))
  await assert.rejects(history(cwd, '../bad', 0))
  await assert.rejects(history(cwd, id, -1))
  await assert.rejects(rename(collision, id, 'Wrong project'))
  await assert.rejects(rename(cwd, id, 'bad\ntitle'))
  const first = await history(cwd, id, 0)
  assert.equal(first.entries.at(-1)?.text, 'Message 149')
  assert.equal(first.more, true)
  assert.equal(first.next, 90)
  // A resumed turn may have appended new records before the user scrolls back.
  const appended = {
    cwd,
    type: 'user',
    sessionId: id,
    uuid: randomUUID(),
    parentUuid: prev,
    isSidechain: false,
    timestamp: new Date(1700000000150).toISOString(),
    message: { role: 'user', content: 'Message 150' },
  }
  await appendFile(transcript, JSON.stringify(appended) + '\n')
  const second = await history(cwd, id, first.next)
  assert.equal(second.next, 30)
  const third = await history(cwd, id, second.next)
  assert.equal(third.more, false)
  assert.equal(third.next, 0)
  await assert.rejects(history(cwd, id, 500), /session changed/)
  assert.deepEqual(
    [...third.entries, ...second.entries, ...first.entries].map((row) => Number(row.text.split(' ')[1])),
    Array.from({ length: 150 }, (_, i) => i),
  )
  await rename(cwd, id, 'Diễn đàn')
  assert.equal((await sessions(cwd))[0]?.title, 'Diễn đàn')
  assert.ok((await readFile(transcript, 'utf8')).startsWith(lines))

  // Exercise the compiled worker boundary in addition to direct SDK tests.
  await build({
    entryPoints: ['src/workspace.ts', 'src/history-worker.ts'],
    bundle: true,
    outdir: root,
    platform: 'node',
    format: 'esm',
    outExtension: { '.js': '.mjs' },
  })
  const compiled = await import((await import('node:url')).pathToFileURL(join(root, 'workspace.mjs')).href)
  const [list, page] = await Promise.all([compiled.sessions(cwd), compiled.history(cwd, id, 0)])
  assert.equal(list[0].title, 'Diễn đàn')
  assert.equal(page.entries.at(-1)?.text, 'Message 150')
  assert.equal(page.next, 91)
  assert.deepEqual(await compiled.history(cwd, id, first.next), second)
})

test('Git overview and diffs keep literal, nested and Unicode names, staged and working changes', async (t) => {
  const root = await temporary(t)
  const cwd = join(root, 'sub space')
  await mkdir(cwd)
  const repo = (...args: string[]) => execFileSync('git', ['-C', root, ...args], { windowsHide: true })
  assert.ok((await git(cwd)).note)
  repo('init', '-q', '-b', 'trunk')
  repo('config', 'core.autocrlf', 'false')
  const name = '-你好 [1] & copy.ts'
  await writeFile(join(cwd, name), 'one\n')
  await writeFile(join(cwd, 'gone'), 'removed\n')
  await writeFile(join(root, 'another'), 'not part of the open folder')
  repo('add', '.')
  repo(
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=test@example.invalid',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '-qm',
    'fixture',
  )
  await writeFile(join(cwd, name), 'two\n')
  repo('add', '.')
  await rm(join(cwd, 'gone'))
  await writeFile(join(cwd, name), 'three\n')
  await writeFile(join(cwd, 'fresh.txt'), 'test\nAPI_KEY=fake_secret_value\n')
  await writeFile(join(cwd, 'binary'), Buffer.from([1, 0, 2]))
  await writeFile(join(root, 'another'), 'still outside')
  const status = await git(cwd)
  assert.equal(status.branch, 'trunk')
  assert.equal(status.changes.length, 4)
  assert.equal(status.changes.find((x) => x.path === name)?.status, 'MM')
  const patch = await diff(cwd, name)
  assert.match(patch, /Staged[\s\S]*-one[\s\S]*\+two[\s\S]*Working tree[\s\S]*-two[\s\S]*\+three/)
  assert.match(await diff(cwd, 'gone'), /-removed/)
  assert.match(await diff(cwd, 'binary'), /binary/)
  const preview = await diff(cwd, 'fresh.txt')
  assert.ok(preview.includes('+test') && !preview.includes('fake_secret_value'))
  await writeFile(join(cwd, '.env.local'), 'USER=secret')
  assert.match(await diff(cwd, '.env.local'), /credentials/)
  await assert.rejects(diff(cwd, '../another'))
})

test('file resolution confines paths and junctions to the selected project', async (t) => {
  const root = await temporary(t)
  const cwd = join(root, 'project')
  const outside = join(root, 'sibling')
  await mkdir(cwd)
  await mkdir(outside)
  await writeFile(join(outside, 'private.txt'), '')
  await writeFile(join(cwd, 'hello world.ts'), '')
  await symlink(outside, join(cwd, 'link'), 'junction')
  for (const path of [
    '../sibling/private.txt',
    'link/private.txt',
    'NUL',
    'hello world.ts:stream',
    '.',
    join(outside, 'private.txt'),
    '\\\\server\\share\\file',
  ])
    await assert.rejects(resolveFile(cwd, path))
  assert.equal(await resolveFile(cwd, 'hello world.ts'), join(cwd, 'hello world.ts'))
})

test('message mapping preserves tool identity, redacts secrets and excludes private data', () => {
  const rows = entries({
    type: 'assistant',
    parent_tool_use_id: 'agent',
    message: {
      content: [
        { type: 'thinking', thinking: 'hidden' },
        { type: 'tool_use', name: 'Read', id: 'call', input: { path: 'demo', apiKey: 'fake-key' } },
        {
          type: 'tool_result',
          tool_use_id: 'call',
          is_error: true,
          content: [{ type: 'text', text: 'failure' }],
        },
        { type: 'image', source: { data: 'private-image' } },
        { type: 'text', text: 'sk-ant-fake0000fake0000' },
        { type: 'unknown' },
        null,
        7,
      ],
    },
  })
  assert.deepEqual(
    rows.map((row) => row.kind),
    ['tool', 'result', 'assistant', 'assistant'],
  )
  assert.equal(rows[0].toolId, rows[1].toolId)
  assert.equal(rows[1].failed, true)
  assert.equal(rows[0].parent, 'agent')
  assert.doesNotMatch(JSON.stringify(rows), /hidden|private-image|fake/)
  assert.doesNotMatch(
    redact('Authorization: Bearer xyzxyzxyz\nANTHROPIC_AUTH_TOKEN=xyz\nhttps://xyz:xyz@example.invalid'),
    /xyz/,
  )
  assert.equal(redact('hello world 你好'), 'hello world 你好')
  assert.equal(
    containsText(
      {
        content: [
          { type: 'thinking', thinking: 'private' },
          { type: 'tool_result', content: 'private' },
        ],
      },
      'private',
    ),
    false,
  )
  assert.equal(containsText({ content: [{ type: 'text', text: 'UTF-8 你好' }] }, 'utf-8 你好'), true)
  assert.equal(containsText({ content: 'API_KEY=fake_secret_value' }, 'fake_secret_value'), false)
})
import { overview, branch, snapshot, compare } from '../src/review-worker.js'
test('turn deltas exclude earlier edits, do not touch index and track committed renames', async (t) => {
  const cwd = await temporary(t)
  const repo = (...args: string[]) => execFileSync('git', ['-C', cwd, ...args], { windowsHide: true })
  repo('init', '-q', '-b', 'main')
  const save = () =>
    repo(
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.invalid',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-qm',
      'test',
    )
  const path = join(cwd, 'code.txt')
  await writeFile(path, 'alpha\n')
  await writeFile(join(cwd, 'old'), 'abc\n')
  repo('add', '.')
  save()
  repo('switch', '-qc', 'feature')
  const initial = await snapshot(cwd)
  repo('mv', 'old', 'new')
  const moving = await overview(cwd)
  assert.equal(moving.changes[0].old, 'old')
  assert.equal(moving.changes[0].plus, 0)
  const moved = await compare(cwd, initial)
  assert.equal(moved.changes[0].old, 'old')
  assert.equal(moved.changes[0].minus, 0)
  save()
  const refs = await branch(cwd)
  assert.equal(refs.changes[0]?.old, 'old')
  assert.equal(refs.changes[0]?.path, 'new')
  await writeFile(path, 'alpha\nbefore\n')
  await writeFile(join(cwd, 'kept'), 'untouched')
  const index = join(cwd, '.git', 'index')
  const bytes = await readFile(index)
  const before = await snapshot(cwd)
  await appendFile(path, 'after\n')
  await writeFile(join(cwd, 'bin'), Buffer.from([0, 1]))
  await rm(join(cwd, 'new'))
  const full = await overview(cwd)
  assert.equal(full.changes.find((c) => c.path === 'code.txt')?.plus, 2)
  assert.equal(full.changes.find((c) => c.path === 'kept')?.plus, 1)
  const last = await compare(cwd, before)
  assert.equal(last.changes.length, 3)
  const code = last.changes.find((c) => c.path === 'code.txt')
  assert.equal(code?.plus, 1)
  assert.doesNotMatch(code?.patch || '', /\+before/)
  assert.equal(last.changes.find((c) => c.path === 'new')?.minus, 1)
  assert.deepEqual(await readFile(index), bytes)
})
test('file deltas belong to one verified operation and skip failures or missing patches', () => {
  const block = { type: 'tool_result', tool_use_id: 'one', content: 'ok' }
  const parse = (data: object, content: object[] = [block]) =>
    entries({ type: 'user', message: { content }, tool_use_result: { filePath: 'sample.lua', ...data } })
  const patch = { structuredPatch: [{ lines: [' same', '-old', '+new', '+next'] }] }
  assert.deepEqual(parse(patch)[0].delta, { plus: 2, minus: 1 })
  assert.deepEqual(parse({ type: 'create', content: 'a\r\nb\r\n' })[0].delta, { plus: 2, minus: 0 })
  assert.deepEqual(parse({ type: 'create', content: 'last' })[0].delta, { plus: 1, minus: 0 })
  assert.equal(parse({ type: 'update', structuredPatch: [], content: 'unknown' })[0].delta, undefined)
  assert.equal(parse(patch, [{ ...block, is_error: true }])[0].delta, undefined)
  assert(parse(patch, [block, { ...block, tool_use_id: 'two' }]).every((e) => !e.delta))
})
test('unified rows track both coordinates, multiple hunks and Git scopes', () => {
  const rows = diffRows(
    'Staged\n--- a/file\n+++ b/file\n@@ -12,2 +12,3 @@\n-\told  \n+\tnew  \n+next\n same\n@@ -80 +81 @@\n-last\n+new\n\\ No newline at end of file\n\nWorking tree\n@@ -0,0 +1 @@\n+first\n',
  )
  assert.deepEqual(
    rows.filter((r) => r.mark).map((r) => [r.old, r.next]),
    [
      [12, undefined],
      [undefined, 12],
      [undefined, 13],
      [13, 14],
      [80, undefined],
      [undefined, 81],
      [undefined, 1],
    ],
  )
  assert.equal(rows[1].text, '\told  ')
  assert.equal(rows[2].text, '\tnew  ')
  assert.deepEqual(diffRows('Binary change.'), [])
  assert.deepEqual(diffRows('@@ -3,4 +3,4 @@\n+partial'), [])
})
test('CLI previews redact secrets and retain counts without sending entire large files', () => {
  const get = (content: string) =>
    entries({
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 'op', content: 'ok' }] },
      tool_use_result: { type: 'create', filePath: 'file.lua', content },
    })[0]
  const small = get('local password = "private123"\r\n\treturn 42')
  assert(small.patch && !small.patch.includes('private123'))
  assert.equal(diffRows(small.patch)[1].text, '\treturn 42')
  const big = get('something\n'.repeat(60000))
  assert.equal(big.patch, undefined)
  assert.equal(big.delta?.plus, 60000)
})
