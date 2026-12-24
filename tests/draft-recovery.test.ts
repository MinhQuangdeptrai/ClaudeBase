import assert from 'node:assert/strict'
import test from 'node:test'
import { chat, takeSubmission, settleSubmission, chatOwnerState, runtimeName } from '../src/state'
import type { Entry } from '../src/shared'

const entry = (): Entry => ({ kind: 'user', text: 'original' })

test('failed text-only sends restore the full draft without duplicating new typing', () => {
  const c = chat('Check')
  c.draft = '  First draft\nKeep formatting '
  const original = entry()
  takeSubmission(c, original)
  assert.equal(c.draft, '')
  c.draft = 'New text while running'
  settleSubmission(c, 'failed')
  settleSubmission(c, 'failed')
  assert.equal(c.draft, '  First draft\nKeep formatting \n\nNew text while running')
  assert.equal(original.failed, true)
  assert.equal(c.sent, undefined)
})

test('interrupted sends recover exact image references, file chips, and quoted text', () => {
  const c = chat('Check')
  const image = { id: 'one', name: 'one.png', url: 'blob:one' }
  c.photos = [image]
  c.files = ['original.ts']
  c.quote = { message: 'original', text: 'Original quote' }
  c.draft = 'Original draft'
  const original = { ...entry(), pictures: [image] }
  takeSubmission(c, original)
  c.files = ['new.ts']
  c.quote = { message: 'new', text: 'New quote' }
  settleSubmission(c, 'stopped')
  assert.deepEqual(c.photos, [image])
  assert.equal(c.photos[0], image)
  assert.deepEqual(c.files, ['original.ts', 'new.ts'])
  assert.equal(c.draft, '> Original quote\n\nOriginal draft')
  assert.equal(c.quote.message, 'new')
  assert.equal(original.pictures, undefined)
})

test('successful sends keep new draft edits out of the submitted snapshot', () => {
  const c = chat('Check')
  c.photos = [{ id: 'one', name: 'one.png', url: 'blob:one' }]
  takeSubmission(c, entry())
  c.draft = 'Next draft'
  assert.equal(settleSubmission(c, 'done')?.photos[0].id, 'one')
  assert.equal(c.draft, 'Next draft')
  assert.deepEqual(c.photos, [])
})

test('runtime ownership labels follow genuine permission and CLI lifecycle events', () => {
  const c = chat('Check')
  assert.equal(runtimeName(c.runtime), 'Claude Code')
  c.runtime = 'agy'
  c.status = 'running'
  assert.equal(runtimeName(c.runtime), 'Antigravity')
  assert.equal(chatOwnerState(c), 'Starting request')
  c.turn = { started: 1 }
  assert.equal(chatOwnerState(c), 'Running')
  c.agyPermission = { runtime: 'agy', id: 'test', execution: 'test', type: 'permission', text: 'Read file' }
  assert.equal(chatOwnerState(c), 'Permission required')
  c.status = 'stopping'
  assert.equal(chatOwnerState(c), 'Stopping')
})
