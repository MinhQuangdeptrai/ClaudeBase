import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { entries } from '../src/entries'
import { Vault } from '../src/vault'
import { setTimeout as delay } from 'node:timers/promises'
import { Continuity } from '../src/continuity'
import { beforeOpen, restore } from '../src/storage'
import { exportUsage, priceEstimate } from '../src/usage'
import type { Price } from '../src/usage'

test('preview and actual payload agree and unchanged memory is tracked per runtime after success', () => {
  const book = new Continuity(':memory:')
  const note = book.inspect('test', 'one', {
    action: 'save',
    scope: 'project',
    body: 'Orchid code 8729',
    pinned: true,
    excluded: false,
  }).notes[0]
  book.inspect('test', 'one', { action: 'options', options: { budget: 8000, capture: false, share: true } })
  const prompt = 'What is the Orchid code?'
  function preview(omit?: string[], skipMemory = false) {
    return book.preview('test', 'one', {
      runtime: 'claude',
      prompt,
      images: [],
      options: { omit, skipMemory },
    })
  }
  const draft = preview()
  assert.match(draft.context, /8729/)
  assert.equal(preview([note.id]).context, '')
  assert.equal(preview(undefined, true).context, '')
  const send = () => book.start('test', 'one', 'claude', prompt, 'testModel', {}, 0)
  assert.equal(send(), draft.context + '\n\nCurrent user request:\n' + prompt)
  book.finish('one', 'stopped')
  assert.equal(preview().context, draft.context)
  send()
  book.finish('one', 'done')
  assert.equal(preview().context, '')
  assert.match(book.preview('test', 'one', { runtime: 'agy', prompt, images: [] }).context, /8729/)
  assert.match(
    book.preview('test', 'one', { runtime: 'claude', prompt, images: [] }, undefined, false).context,
    /8729/,
  )
  book.inspect('test', 'one', {
    action: 'save',
    scope: 'project',
    id: note.id,
    revision: note.revision,
    body: 'Orchid code 1289',
    pinned: true,
    excluded: false,
  })
  assert.match(preview().context, /1289/)
  book.inspect('test', 'one', { action: 'delete', id: note.id, revision: note.revision + 1 })
  assert.equal(preview().context, '')
  book.db.close()
})
test('reported model cumulative cost and unknown cache counts stay separate from estimates and exports omit private fields', () => {
  const b = new Continuity(':memory:')
  const price: Price = {
    provider: 'gateway',
    model: 'exact',
    currency: 'VND',
    input: 10,
    read: 2,
    create: 8,
    output: 20,
  }
  b.ledger.price(price)
  const u = {
    input: 1000,
    cacheRead: 1000,
    cacheWrite: 0,
    output: 1000,
    cost: 44,
    roundTrips: 3,
    costScope: 'resumed cumulative estimate' as const,
  }
  b.start(
    '/private/directory',
    'private-id',
    'claude',
    'password=sample-private-value',
    'exact',
    {},
    0,
    undefined,
    false,
    undefined,
    { provider: 'gateway' },
  )
  b.finish('private-id', 'done', u)
  b.start('/private/directory', 'private-id', 'agy', 'Question', 'unknown', {}, 0)
  b.finish('private-id', 'done')
  const ledger = b.ledger.read({ from: 0, to: Date.now() + 10 })
  assert.equal(ledger.totals.submissions, 2)
  assert.equal(ledger.totals.roundTrips, 3)
  assert.equal(ledger.totals.tokenCoverage, 1)
  assert.equal(ledger.rows[1].usage?.cost, 44)
  assert.equal(ledger.rows[1].estimated, 0.032)
  assert.equal(priceEstimate({ input: 12 }, price), undefined)
  for (const format of ['csv', 'json'] as const)
    assert.doesNotMatch(exportUsage(ledger.rows, format), /private-id|private-value|private\/directory/)
  b.db.close()
})
test('consistent legacy backup, migration and corrupt-database restore preserve records', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cb2rc2-'))
  try {
    const path = join(dir, 'workspace.sqlite')
    const old = new Continuity(path)
    old.start('fixture', 'one', 'claude', 'existing history', 'exact', {}, 0)
    old.finish('one', 'done')
    old.db.exec(
      'drop table prices; drop table memory_sent; drop index usage_date; alter table turns drop column metrics; pragma user_version=1;',
    )
    old.db.close()
    await beforeOpen(path)
    const backupName = readdirSync(join(dir, 'backups'))[0]
    const legacy = join(dir, 'backups', backupName)
    const copied = new DatabaseSync(legacy, { readOnly: true })
    assert.equal(copied.prepare('pragma user_version').get()?.user_version, 1)
    copied.close()
    const upgraded = new Continuity(path)
    assert.equal(upgraded.db.prepare('pragma user_version').get()?.user_version, 2)
    assert.equal(upgraded.history(upgraded.find('fixture', 'one')!, 0).entries[0].text, 'existing history')
    upgraded.db.close()
    writeFileSync(path, 'corrupt')
    await assert.rejects(beforeOpen(path))
    await restore(legacy, path)
    assert.ok(readdirSync(dir).some((n) => n.includes('.previous-')))
    const restored = new Continuity(path)
    assert.ok(restored.find('fixture', 'one'))
    restored.db.close()
  } finally {
    rmSync(dir, { recursive: true })
  }
})

test('vault watcher imports an edit and conflict resolution preserves the alternate file', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cb-rc2-vault-'))
  const book = new Continuity(':memory:')
  const vault = new Vault(book.db)
  try {
    const cwd = 'test',
      id = 'one'
    const command = {
      action: 'save' as const,
      scope: 'project' as const,
      body: 'Original note',
      pinned: false,
      excluded: false,
    }
    const result = book.inspect(cwd, id, command)
    const note = result.notes[0]
    vault.choose(cwd, dir)
    vault.set(cwd, ['project'], true)
    vault.sync(cwd)
    vault.watchChanges(cwd)
    const folder = join(dir, 'ClaudeBase', 'Projects')
    const file = join(folder, note.id + '.md')
    const original = readFileSync(file, 'utf8')
    writeFileSync(file, original.replace('Original note', 'External change'))
    for (let i = 0; i < 30 && !vault.get(cwd)?.report.includes('1 imported'); i++) await delay(100)
    assert.equal(book.inspect(cwd, id, { action: 'list' }).notes[0].body, 'External change')
    vault.closeWatchers()
    book.inspect(cwd, id, { ...command, id: note.id, revision: 2, body: 'Local version' })
    writeFileSync(file, original.replace('Original note', 'Second external version'))
    vault.sync(cwd)
    assert.match(vault.get(cwd)!.report, /Conflict/)
    vault.resolve(cwd, result.uid, { action: 'resolve', id: note.id, revision: 3, choice: 'local' })
    assert.match(readFileSync(file, 'utf8'), /Local version/)
    const alternate = readdirSync(folder).find((file) => file.endsWith('.conflict.md'))!
    assert.match(readFileSync(join(folder, alternate), 'utf8'), /Second external version/)
  } finally {
    vault.closeWatchers()
    book.db.close()
    rmSync(dir, { recursive: true })
  }
})

test('restart import does not treat Claude sub-agent notifications as new turns', () => {
  const book = new Continuity(':memory:')
  const user = { type: 'user' as const, message: { content: 'Run two agents' } }
  const marked = {
    type: 'user' as const,
    message: { content: '<task-notification>\nprogress</task-notification>' },
    origin: { kind: 'task-notification', producer: 'session-task' },
  }
  assert.equal(entries(marked).length, 0)
  assert.equal(entries({ ...marked, origin: undefined }).length, 1)
  const reply = {
    type: 'assistant' as const,
    message: { content: [{ type: 'text', text: 'Birch completed.' }] },
  }
  book.start('test', 'one', 'claude', user.message.content, 'model', {}, 0)
  book.entry('one', entries(reply)[0])
  book.finish('one', 'done')
  const rows = [user, marked, reply].flatMap((msg, i) => entries(msg).map((e) => ({ ...e, uuid: String(i) })))
  book.importNative('test', 'one', { entries: rows, next: 0, more: false }, 'Existing')
  assert.deepEqual(
    book.history(book.find('test', 'one')!, 0).entries.map((e) => e.text),
    ['Run two agents', 'Birch completed.'],
  )
  book.db.close()
})
