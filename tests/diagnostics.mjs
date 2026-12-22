import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { _electron as electron } from 'playwright-core'
import { join, resolve } from 'node:path'
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const root = await mkdtemp(join(tmpdir(), 'cb16-')),
  user = join(root, 'user'),
  cwd = join(root, 'workspace')
const interrupted = randomUUID(),
  id = randomUUID()
for (const d of [user, cwd]) await mkdir(d)
await writeFile(
  join(user, 'preferences.json'),
  JSON.stringify({
    roots: [cwd],
    cwd,
    selected: {},
    interrupted: { [cwd]: interrupted },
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
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 0 })
  })
  assert.equal((await get('screenshot')).status, 'unavailable')
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1 })
  })
  const img = await call('screenshot')
  assert.equal(img.type, 'image')
  await writeFile('.test/cb16.jpg', Buffer.from(img.data, 'base64'))
  const saved = await w.evaluate(
    async ({ cwd, id }) => {
      window.dispatchEvent(new ErrorEvent('error', { message: 'secret-fixture' }))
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
  assert.equal((await get('get_logs', { limit: 1 })).items.length, 1)
  assert((await get('get_sessions')).items.some((r) => r.sessionId === interrupted))
  await app.evaluate(({ app }) => app.exit(17)).catch(() => {})

  await new Promise((r) => setTimeout(r, 500))
  const offline = await get('health')
  assert.equal(offline.status, 'stale')
  assert.equal((await get('get_errors', { method: 'run' })).total, 1)
  console.log('PASS discovery, live, consent, denial, IPC, renderer, filtering, offline')
  assert.equal(saved, interrupted, 'Lost prior recovery marker on rejected resume')
} finally {
  await app?.close().catch(() => {})
  await client.close()
  await rm(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 })
}
