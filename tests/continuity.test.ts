import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  renameSync,
  existsSync,
  rmSync,
  symlinkSync,
  mkdirSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { Continuity } from '../src/continuity'
import { Vault } from '../src/vault'
import type { Note, Scope } from '../src/memory'
const id = randomUUID()
const cwd = 'Check'
const create = (body: string, scope: Scope = 'project') => ({
  action: 'save' as const,
  body,
  scope,
  pinned: false,
  excluded: false,
})
const edit = (n: Note, body: string) => ({ ...create(body, n.scope), id: n.id, revision: n.revision })
const list = { action: 'list' as const }
const temp = () => mkdtempSync(join(tmpdir(), 'cb20-'))
test('one logical identity, independent cursors, incremental replay after cancellation, no repeats on resume', () => {
  const b = new Continuity(':memory:')
  const link = b.ensure(cwd, id)
  assert.notEqual(link.uid, id)
  assert.notEqual(link.agy, id)
  assert.throws(() => b.find('other', id))
  b.start(cwd, id, 'claude', 'objective Kestrel', 'm', {}, 0)
  b.entry(id, { kind: 'assistant', text: 'first answer' })
  b.finish(id, 'done')
  assert.match(b.start(cwd, id, 'agy', 'continue', 'a', {}, 0), /first answer/)
  b.finish(id, 'stopped')
  assert.match(b.start(cwd, id, 'agy', 'continue', 'a', {}, 0), /first answer/)
  b.entry(id, { kind: 'assistant', text: 'second answer' })
  b.finish(id, 'done')
  const back = b.start(cwd, id, 'claude', 'finish', 'm', {}, 0)
  assert.match(back, /second answer/)
  assert.doesNotMatch(back, /first answer/)
  b.finish(id, 'done')
  assert.equal(b.start(cwd, id, 'claude', 'again', 'm', {}, 0), 'again')
  b.finish(id, 'done')
  const page = {
    entries: [{ uuid: randomUUID(), kind: 'user' as const, text: 'again' }],
    more: false,
    next: 0,
  }
  b.importNative(cwd, id, page, 'title')
  b.importNative(cwd, id, page, 'title')
  assert.equal(b.history(link, 0).entries.filter((e) => e.kind === 'user').length, 5)
  assert.equal(b.sessions(cwd, '', [{ id, title: 'test', time: 0 }]).length, 1)
  b.db.close()
})
test('interrupted turn reopens with same identities and does not advance a handoff', () => {
  const dir = temp(),
    file = join(dir, 'test.db')
  let b = new Continuity(file)
  const handle = b.switch(cwd, id, 'agy')
  b.start(cwd, id, 'claude', 'orchard', 'm', {}, 0)
  b.finish(id, 'done')
  b.start(cwd, id, 'agy', 'continue', 'a', {}, 0)
  b.db.close()
  b = new Continuity(file)
  const link = b.find(cwd, id)!
  assert.equal(handle, link.agy)
  assert.match(b.history(link, 0).entries.at(-1)!.text, /Interrupted/)
  assert.match(b.prepare(link, 'agy', 'retry').context, /orchard/)
  b.db.close()
  rmSync(dir, { recursive: true })
})
test('scope, sharing consent, FTS, pinning, exclusion, revision checks and deletion', () => {
  const b = new Continuity(':memory:')
  const link = b.ensure(cwd, id)
  b.inspect(cwd, id, create('general', 'global'))
  b.inspect(cwd, id, create('private', 'conversation'))
  const note = b.inspect(cwd, id, create('Kestrel only')).notes.find((n) => n.scope === 'project')!
  assert.equal(b.inspect(cwd, id, create('Kestrel only')).notes.length, 3)
  assert.equal(b.inspect('other', randomUUID(), list).notes.length, 1)
  assert.equal(b.inspect(cwd, randomUUID(), list).notes.length, 2)
  assert.equal(b.prepare(link, 'agy', 'Kestrel').context, '')
  b.inspect(cwd, id, { action: 'options', options: { capture: false, budget: 1000, share: true } })
  assert.match(b.prepare(link, 'agy', 'Kestrel').context, /Kestrel only/)
  assert.equal(b.prepare(link, 'agy', 'unrelated').context, '')
  b.inspect(cwd, id, { ...edit(note, 'corrected'), pinned: true })
  assert.match(b.prepare(link, 'claude', 'unrelated').context, /corrected/)
  assert.throws(() => b.inspect(cwd, id, edit(note, 'stale')))
  b.inspect(cwd, id, { ...edit({ ...note, revision: 2 }, 'corrected'), excluded: true })
  assert.equal(b.prepare(link, 'agy', 'corrected').context, '')
  b.inspect(cwd, id, { action: 'delete', id: note.id, revision: 3 })
  assert.equal(b.inspect(cwd, id, { action: 'list', query: 'corrected' }).notes.length, 0)
  b.db.close()
})
test('credential files and secrets omitted, bounded payload, full original user input goes to intended runtime only', () => {
  const b = new Continuity(':memory:')
  const link = b.ensure(cwd, id)
  b.inspect(cwd, id, { action: 'options', options: { capture: true, budget: 1000, share: false } })
  const original = 'password=hunter123\n' + 'X'.repeat(5000)
  assert.equal(b.start(cwd, id, 'claude', original, 'm', {}, 0), original)
  b.entry(id, { kind: 'tool', tool: 'Read', toolId: 't', text: '{"file_path":".env"}' })
  b.entry(id, { kind: 'result', toolId: 't', text: 'abcdefg12345' })
  b.finish(id, 'done')
  assert.doesNotMatch(
    JSON.stringify(b.history(link, 0)) + JSON.stringify(b.inspect(cwd, id, list)),
    /hunter123|abcdefg12345/,
  )
  assert.ok(b.prepare(link, 'agy', 'next').context.length <= 1000)
  b.db.close()
})
test('Markdown round trips, no loops, conflict and moved vault preserve both versions', () => {
  const dir = temp()
  const b = new Continuity(':memory:'),
    v = new Vault(b.db)
  v.choose(cwd, dir)
  let n = b.inspect(cwd, id, create('orchard')).notes[0]
  v.sync(cwd)
  const path = join(dir, 'ClaudeBase', 'Projects', n.id + '.md')
  const rewrite = (value: string) =>
    writeFileSync(path, readFileSync(path, 'utf8').replace(/[^\n]+\n$/, value + '\n'))
  for (const body of ['apple', 'pear']) {
    rewrite(body)
    v.sync(cwd)
    n = b.inspect(cwd, id, list).notes[0]
    assert.equal(n.body, body)
    v.sync(cwd)
    assert.match(v.get(cwd)!.report, /0 exported · 0 imported/)
  }
  rewrite('date')
  b.inspect(cwd, id, edit(n, 'orange'))
  v.sync(cwd)
  assert.match(v.get(cwd)!.report, /Conflict/)
  assert.match(readFileSync(path, 'utf8'), /date/)
  assert.equal(b.inspect(cwd, id, list).notes[0].body, 'orange')
  writeFileSync(path, 'broken')
  v.sync(cwd)
  assert.match(readFileSync(path, 'utf8'), /broken/)
  renameSync(join(dir, 'ClaudeBase'), join(dir, 'moved'))
  v.sync(cwd)
  assert.match(v.get(cwd)!.report, /unavailable/)
  b.db.close()
  rmSync(dir, { recursive: true })
})
test('delete removes unmodified export and vault refuses redirected directory', () => {
  const dir = temp()
  const b = new Continuity(':memory:'),
    v = new Vault(b.db)
  v.choose(cwd, dir)
  const n = b.inspect(cwd, id, create('token=disposable123')).notes[0]
  v.sync(cwd)
  const path = join(dir, 'ClaudeBase', 'Projects', n.id + '.md')
  assert.doesNotMatch(readFileSync(path, 'utf8'), /disposable123/)
  b.inspect(cwd, id, { action: 'delete', id: n.id, revision: 1 })
  v.removeDeleted()
  assert.equal(existsSync(path), false)
  const target = join(dir, 'outside')
  mkdirSync(target)
  symlinkSync(target, join(dir, 'ClaudeBase', 'Global'), 'junction')
  v.set(cwd, ['global'], true)
  const g = b.inspect(cwd, id, create('private', 'global')).notes[0]
  v.automatic()
  assert.equal(existsSync(join(target, g.id + '.md')), false)
  b.db.close()
  rmSync(dir, { recursive: true })
})
