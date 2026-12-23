import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { _electron as electron } from 'playwright-core'
import { join, resolve } from 'node:path'
import { mkdir, mkdtemp, writeFile, rm, copyFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { serveDiagnostics } from '../src/diagnostic-pipe.ts'
const root = await mkdtemp(join(tmpdir(), 'cb16-')),
  user = join(root, 'user'),
  cwd = join(root, 'workspace')
const interrupted = randomUUID(),
  id = randomUUID()
const agyPath = join(root, 'agy.exe')
const agyId = randomUUID()
for (const d of [user, cwd]) await mkdir(d)
await writeFile(
  join(user, 'preferences.json'),
  JSON.stringify({
    roots: [cwd],
    cwd,
    selected: {},
    interrupted: { [cwd]: interrupted },
    agyPath,
    agy: [{ id: agyId, native: randomUUID(), cwd, state: 'running' }],
    theme: 'deep',
    model: '',
  }),
)
const client = new Client({ name: 'cb-test', version: '1' })
const call = async (name, args = {}) =>
  (await client.callTool({ name: 'cb_' + name, arguments: args })).content[0]
const get = async (...args) => JSON.parse((await call(...args)).text)
let app
try {
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [resolve('scripts/diagnostics.mjs'), user] }),
  )
  const names = (await client.listTools()).tools.map((t) => t.name)
  console.log('discovery', names)
  assert.equal(names.length, 6)
  assert.equal((await get('health')).status, 'unavailable')
  const dir = join(user, 'diagnostics')
  await mkdir(dir)
  const close = serveDiagnostics(
    dir,
    async () => ({
      version: '1.7.0-rc.1',
      processes: 1,
      cpu: 0,
      memoryMiB: 100,
      cli: 0,
      queued: 0,
      active: [],
      browser: { open: false, visible: false, loading: false, failed: false, url: 'secret-fixture' },
      authorization: 'secret-fixture',
    }),
    async () => undefined,
  )
  try {
    let summary
    for (let i = 0; i < 20; i++) {
      summary = await get('health')
      if (summary.status === 'live') break
      await new Promise((r) => setTimeout(r, 25))
    }
    assert.equal(summary.status, 'live')
    assert(!JSON.stringify(summary).includes('secret-fixture'))
  } finally {
    close()
  }
  const start = Date.now()
  app = await electron.launch({
    executablePath: resolve(process.argv[2]),
    args: ['--user-data-dir=' + user],
    env: { ...process.env, CLAUDE_CONFIG_DIR: user, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
  })
  const w = await app.firstWindow()
  await w.getByLabel('Prompt', { exact: true }).waitFor({ timeout: 12000 })
  console.log('startup to prompt ms', Date.now() - start)
  const latency = await w.evaluate(async () => {
    const timings = []
    for (let i = 0; i < 100; i++) {
      const start = performance.now()
      await window.base.prefs()
      timings.push(performance.now() - start)
    }
    timings.sort((a, b) => a - b)
    return { median: timings[49], p95: timings[94] }
  })
  const delay = await app.evaluate(async () => {
    const delays = []
    for (let i = 0; i < 50; i++) {
      const start = performance.now()
      await new Promise((r) => setTimeout(r, 10))
      delays.push(performance.now() - start - 10)
    }
    return delays.sort((a, b) => a - b)[47]
  })
  console.log('100 IPC round trips ms', latency, '10 ms main timer p95 drift', delay)
  const health = await get('health')
  console.log(health.status, health.state)
  assert.equal(health.status, 'live')
  assert.equal(health.state.cli, 0)
  if (process.argv.includes('--attended-capture')) {
    console.log('Review the isolated window. Decline first, then share once only if safe.')
    assert.equal((await get('screenshot')).status, 'unavailable')
    const img = await call('screenshot')
    assert.equal(img.type, 'image')
    assert(Buffer.from(img.data, 'base64').length <= 360000)
    console.log('PASS attended denial and sharing')
  } else console.log('SKIPPED interactive screenshot disclosure')
  const saved = await w.evaluate(
    async ({ cwd, id }) => {
      window.dispatchEvent(new ErrorEvent('error', { message: 'secret-fixture' }))
      await window.base.telemetry('queued', id)
      await window.base.telemetry('dropped', id)
      try {
        await window.base.run({ cwd, id, resume: true, prompt: 'secret-fixture', mode: 'manual', model: '' })
        throw Error('unexpected submission')
      } catch (e) {
        if (!String(e).includes('Native transcript missing')) throw e
      }
      return (await window.base.prefs()).interrupted[cwd]
    },
    { cwd, id },
  )
  const errors = await get('get_errors')
  console.log(
    'failures',
    errors.items.map((e) => [e.component, e.event, e.method]),
    'recovery marker preserved',
    saved === interrupted,
  )
  assert(!JSON.stringify(errors).includes('secret-fixture'))
  assert(errors.items.some((e) => e.component === 'renderer'))
  const failed = errors.items.find((e) => e.method === 'run')
  assert(failed)
  const trace = await get('get_ipc_trace', { correlationId: failed.correlationId })
  assert.equal(trace.total, 2)
  const queue = await get('get_logs', { sessionId: id, component: 'queue', limit: 1 })
  assert.equal(queue.next, 1)
  const taskId = queue.items[0].taskId
  assert(taskId)
  const task = await get('get_logs', { taskId, provider: 'claudebase', offset: queue.next })
  assert.deepEqual(
    task.items.map((r) => r.event),
    ['queued'],
  )
  assert.equal((await get('get_logs', { taskId, provider: 'claude-code' })).total, 0)
  assert.equal((await get('get_logs', { limit: 1 })).items.length, 1)
  assert((await get('get_sessions')).items.some((r) => r.sessionId === interrupted))
  const roles = ['background', 'manager', 'side']
  for (const role of roles) {
    const sessionId = randomUUID()
    await assert.rejects(
      w.evaluate(
        ({ cwd, id, role }) =>
          window.base.run({
            cwd,
            id,
            resume: true,
            prompt: 'permission-fixture',
            mode: 'bypassPermissions',
            model: '',
            [role]: true,
          }),
        { cwd, id: sessionId, role },
      ),
      /Full access is only available to foreground chats/,
    )
    assert.equal((await get('get_errors', { sessionId, method: 'run' })).total, 1)
    assert.equal((await get('get_logs', { sessionId, component: 'cli' })).total, 0)
  }
  console.log('PASS Full access rejected for background, Manager, Side Chat')
  if (process.argv.includes('--cancel-startup')) {
    const cancelledId = randomUUID()
    const marker = await w.evaluate(
      async ({ cwd, id }) => {
        await Promise.all([
          window.base.run({ cwd, id, resume: true, prompt: 'cancel-fixture', mode: 'manual', model: '' }),
          window.base.stop(id),
        ])
        return (await window.base.prefs()).interrupted[cwd]
      },
      { cwd, id: cancelledId },
    )
    let stopped
    for (let i = 0; i < 10; i++) {
      stopped = await get('get_sessions', { sessionId: cancelledId })
      if (stopped.items[0]?.event === 'stopped') break
      await new Promise((r) => setTimeout(r, 60))
    }
    assert.equal(stopped.items[0]?.event, 'stopped')
    assert.equal((await get('get_logs', { sessionId: cancelledId, component: 'cli' })).total, 0)
    assert.equal(marker, interrupted, 'Lost prior recovery marker on pre-launch cancellation')
    console.log('PASS pre-launch cancel, stopped event, no subprocess, prior recovery marker retained')
  }
  if (process.argv.includes('--runtime18')) {
    const execution = randomUUID()
    const load = { cwd, id: agyId, execution }
    assert.equal((await w.evaluate(() => window.base.prefs())).agy[0].state, 'interrupted')
    await assert.rejects(
      w.evaluate((x) => window.base.agyRun({ ...x, mode: 'bypassPermissions' }), load),
      /Invalid AGY request/,
    )
    await assert.rejects(
      w.evaluate((x) => window.base.agyStop(x.id, x.execution), load),
      /Expired AGY/,
    )
    await assert.rejects(
      w.evaluate((x) => window.base.agyApprove(x.id, x.execution, x.execution, true), load),
      /Expired AGY/,
    )
    await assert.rejects(
      w.evaluate((x) => window.base.agyRun(x), load),
      /AGY unavailable/,
    )
    // Local fault injection. This Windows utility exits without speaking ACP. No model prompt.
    await copyFile(join(process.env.SystemRoot, 'System32', 'where.exe'), agyPath)
    await assert.rejects(
      w.evaluate((x) => window.base.agyRun(x), load),
      /exited before completion|connection lost/,
    )
    const failed = await get('get_errors', { taskId: execution, provider: 'agy' })
    assert(failed.items.some((e) => e.component === 'cli' && e.exitCode !== 0))
    assert.equal((await get('get_logs', { taskId: execution, provider: 'claude-code' })).total, 0)
    assert.equal((await get('health')).state.agyActive.length, 0)
    assert.equal((await get('health')).state.cli, 0)
    assert.equal((await w.evaluate(() => window.base.prefs())).interrupted[cwd], interrupted)
    await w.getByLabel('Prompt', { exact: true }).waitFor()
    console.log(
      'PASS interrupted AGY, invalid IPC, expired approvals, missing exe, early exit, scoped errors, released lock',
    )
  }
  await app.evaluate(({ app }) => app.exit(17)).catch(() => {})

  await new Promise((r) => setTimeout(r, 500))
  const offline = await get('health')
  assert.equal(offline.status, 'stale')
  assert.equal((await get('get_errors', { method: 'run' })).total, 1 + roles.length)
  console.log('PASS discovery, live, health allowlist, IPC, renderer, task and provider filtering, offline')
  assert.equal(saved, interrupted, 'Lost prior recovery marker on rejected resume')
} finally {
  await app?.close().catch(() => {})
  await client.close()
  await rm(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 })
}
