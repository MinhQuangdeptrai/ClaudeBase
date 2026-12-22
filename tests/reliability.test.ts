import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chat, receive, failStart } from '../src/state'
import { newer } from '../src/maintenance'
import { references } from '../src/Navigator'
import type { Entry } from '../src/shared'

test('startup rejection drops only the affected follow-up, once, before a retry', () => {
  const target = chat('workspace')
  const other = chat('workspace')
  const events: string[][] = []
  const audit = (...args: string[]) => events.push(args)
  target.status = 'running'
  target.queued = 'only if first attempt succeeds'
  other.queued = 'independent'
  assert.equal(failStart(target, audit), true)
  assert.equal(target.status, 'failed')
  assert.equal(failStart(target, audit), false)
  assert.deepEqual(events, [[target.id, 'queue cancelled']])
  target.status = 'running'
  receive(target, { type: 'end', id: target.id, status: 'done' })
  assert.equal(target.queued, undefined)
  assert.equal(other.queued, 'independent')
})

test('completed blocks stay private until end while permission events remain live', () => {
  const x = chat('workspace')
  x.status = 'running'
  x.entries.push({ kind: 'user', text: 'fixture' })
  const id = x.id
  const answer: Entry = { kind: 'assistant', text: '### **Ready**' }
  receive(x, { type: 'delta', id, text: '### **Re' })
  receive(x, { type: 'entry', id, entry: answer })
  receive(x, { type: 'approval', id, approval: { tool: 'Read', input: {}, requestId: 'q' } })
  assert.equal(x.approvals.length, 1)
  assert.equal(x.partial, '')
  assert.equal(x.entries.filter((x) => !x.buffered).length, 1)
  receive(x, { type: 'end', id, status: 'done' })
  assert.deepEqual(
    x.entries.filter((x) => !x.buffered).map((e) => e.text),
    ['fixture', '### **Ready**'],
  )
})
test('stop releases partial content once with status', () => {
  const x = chat('workspace'),
    id = x.id
  x.status = 'running'
  receive(x, { id, type: 'delta', text: '**interrupted' })
  receive(x, { id, type: 'end', status: 'stopped' })
  assert.equal(x.entries.filter((e) => e.kind === 'assistant').length, 1)
  assert.equal(x.entries[0].text, '**interrupted')
  assert.equal(x.status, 'stopped')
})
test('link types and literal original strings survive, slash commands stay plain', () => {
  const links = [
    'https://github.com/topics/grok-bot',
    'https://github.com/team/project',
    'https://github.com/team/project/pull/12',
    'https://github.com/team/project/issues/25',
    'https://github.com/team/project/blob/main/file.ts',
    'localhost:9000',
    'https://example.org/?x=%20&test=true',
    'C:\\Test Files\\file.ts',
    'D:\\project\\',
  ]
  const found = references(links.join('\n'))
  assert.deepEqual(
    found.map((f) => f.raw),
    links,
  )
  assert.equal(found[0].label, 'GitHub Topic · grok-bot')
  assert.match(found[2].label, /Pull request/)
  assert.match(found[4].label, /GitHub File/)
  assert.deepEqual(references('/compact'), [])
})
test('update channel never treats a downgrade, missing or malformed version as an upgrade', () => {
  assert(newer('2.1.355', '2.1.99'))
  for (const value of ['2.1.1', '2.1.355', '', 'HTML', '2.2.0-rc']) assert(!newer(value, '2.1.355'))
})
