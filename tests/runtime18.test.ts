import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  AgyTurn,
  agyEnv,
  claudeEnv,
  locateAgy,
  validId,
  describeFailure,
  loadedModel,
  agyConfiguration,
} from '../src/agy'
import { journal, records } from '../src/telemetry'
import { entries } from '../src/entries'

test('AGY shows effort only from the native thought_level selector', () => {
  const option = {
    type: 'select',
    id: 'thought_level',
    currentValue: 'xhigh',
    options: [
      { value: 'xhigh', name: 'Extra' },
      { value: 'high', name: 'High' },
    ],
  }
  assert.deepEqual(agyConfiguration([option]).effort, {
    id: option.id,
    currentValue: 'xhigh',
    options: option.options,
  })
  assert.equal(agyConfiguration([{ ...option, id: 'effort' }]).effort, undefined)
  assert.equal(agyConfiguration([{ ...option, currentValue: 'low' }]).effort, undefined)
})

test('Only a CLI synthetic placeholder disappears from restored history', () => {
  const response = (model: string) =>
    entries({
      type: 'assistant',
      message: { model, content: [{ type: 'text', text: 'No response requested.' }] },
    })
  assert.equal(response('<synthetic>').length, 0)
  assert.equal(response('real').length, 1)
})

test('AGY history load preserves an available selection across a CLI default change', () => {
  const models = { currentModelId: 'default', availableModels: [{ modelId: 'saved' }] }
  assert.equal(loadedModel('saved', models), 'saved')
  assert.equal(loadedModel('removed', models), 'default')
  assert.equal(loadedModel(undefined, models), 'default')
})
test('AGY discovery fails closed on invalid override even with a valid PATH', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'cb-agy-path-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const path = join(dir, 'agy.exe')
  await writeFile(path, '')
  const env = { PATH: dir }
  assert.throws(() => locateAgy('', {}), /unavailable/)
  assert.throws(() => locateAgy('agy.exe', env), /unavailable/)
  assert.throws(() => locateAgy(join(dir, 'other.exe'), env), /unavailable/)
  if (process.platform === 'win32') assert.equal(locateAgy('', env).toLowerCase(), path.toLowerCase())
})
test('AGY credentials and configuration are native, permission and cancellation are scoped', () => {
  assert.deepEqual(
    agyEnv({
      PATH: 'bin',
      CLAUDE_CONFIG_DIR: 'secret',
      ANTHROPIC_API_KEY: 'private',
      GOOGLE_API_KEY: 'private',
      NODE_OPTIONS: 'x',
      ELECTRON_RUN_AS_NODE: '1',
    }),
    { PATH: 'bin' },
  )
  const a = new AgyTurn(),
    b = new AgyTurn()
  assert.deepEqual(
    claudeEnv({ AGY_TOKEN: 'x', GEMINI_API_KEY: 'y', ANTIGRAVITY_SETTINGS: 'z', CLAUDE_CONFIG_DIR: 'owned' }),
    { CLAUDE_CONFIG_DIR: 'owned' },
  )
  assert.throws(() => a.approve(randomUUID(), true), /Expired/)
  a.cancel()
  assert(a.cancelled && !b.cancelled)
  assert.equal(validId(randomUUID()), true)
  for (const value of [null, '--resume', 'file', 'x' + randomUUID(), [randomUUID()]]) assert(!validId(value))
  assert.match(describeFailure('401 secret'), /authentication/)
  assert.match(describeFailure('resource exhausted'), /quota/)
  assert(!describeFailure('401 secret').includes('secret'))
})
test('Journal keeps runtime and task even for colliding local session IDs', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'cb18-log-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const j = journal(dir),
    sessionId = randomUUID(),
    taskId = randomUUID()
  j.write('cli', 'exit', { sessionId, exitCode: 0 })
  j.write('cli', 'failure', { runtime: 'agy', sessionId, taskId, exitCode: 3, error: Error('private-value') })
  j.flush()
  const rows = await records(dir)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].provider, 'agy')
  assert.equal(rows[0].exitCode, 3)
  assert.equal(rows[0].taskId, taskId)
  assert.equal(rows[1].provider, 'claude-code')
  assert(!JSON.stringify(rows).includes('private-value'))
})
