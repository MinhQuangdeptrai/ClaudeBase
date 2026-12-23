import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { AgyTurn, agyEnv, claudeEnv, locateAgy, validId, describeFailure } from '../src/agy'
import { deskRegistered, deskError, desktopPhase } from '../src/desktopState'
import { journal, records } from '../src/telemetry'

test('DeskDive requires live registration and every essential tool', () => {
  const tools = ['desktop_act', 'desktop_observe', 'session_status', 'session_stop'].map(
    (x) => 'mcp__deskdive__' + x,
  )
  assert.equal(deskRegistered('connected', tools), true)
  for (const status of ['pending', undefined, 'disconnected', 'failed', 'needs-auth'])
    assert.equal(deskRegistered(status, tools), false)
  for (const name of tools)
    assert.equal(
      deskRegistered(
        'connected',
        tools.filter((x) => x !== name),
      ),
      false,
    )
})
test('DeskDive cannot show historical readiness for the next message', () => {
  assert.equal(desktopPhase(false, false, true, true, true, false), 'Disconnected')
  assert.equal(desktopPhase(true, false, true, true, true, false), 'Authorized')
  assert.equal(desktopPhase(true, true, false, false, false, false), 'Connecting')
  assert.equal(desktopPhase(true, true, true, false, true, false), 'Failed')
  assert.equal(desktopPhase(true, true, true, true, false, false), 'Connected')
  assert.equal(desktopPhase(true, true, true, true, true, false), 'Active')
  assert.equal(desktopPhase(true, true, true, true, true, true), 'Failed')
})
test('DeskDive actionable failures do not echo sensitive input', () => {
  for (const [msg, pattern] of [
    ['No such tool (deny rule)', 'Authorize'],
    ['physical takeover', 'paused'],
    ['unknown variant', 'schema'],
    ['closed', 'transport'],
    ['401', 'Authentication'],
  ]) {
    const tip = deskError(msg + ' private-value')
    assert(tip.includes(pattern))
    assert(!tip.includes('private-value'))
  }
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
