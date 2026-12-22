import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, appendFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { journal, records } from '../src/telemetry.ts'
import { serveDiagnostics, live } from '../src/diagnostic-pipe.ts'
import { createConnection } from 'node:net'

test('first error after a truncated crash tail remains readable on restart', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'cb-restart-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'events.jsonl')
  journal(dir).write('app', 'quit')
  await appendFile(file, '{"timestamp":"')
  journal(dir).write('renderer', 'crash', { exitCode: 17 })
  assert.deepEqual(
    (await records(dir)).map((r) => r.event),
    ['crash', 'quit'],
  )
})

test('journal limits, rotation, payload denial, forged fields and truncated tail', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'cb-log-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const log = journal(dir)
  const secret = 'private-fixture'
  for (let i = 0; i < 6400; i++) log.write('ipc', 'response', { method: 'prefs', durationMs: i })
  log.write('app', 'failure', {
    error: Object.assign(Error('Bearer ' + secret), { code: secret }),
    method: secret,
    sessionId: secret,
  })
  const file = join(dir, 'events.jsonl')
  for (const path of [file, file + '.1']) {
    assert((await stat(path)).size <= 1048576)
    assert(!(await readFile(path, 'utf8')).includes(secret))
  }
  await appendFile(
    file,
    JSON.stringify({
      timestamp: new Date().toISOString(),
      component: 'app',
      event: 'quit',
      stack: [secret],
      prompt: secret,
      cookie: secret,
      authorization: secret,
    }) + '\n{"',
  )
  const rows = await records(dir)
  assert(!JSON.stringify(rows).includes(secret))
  assert.equal(rows[0].event, 'quit')
  assert.equal(rows[1].severity, 'error')
  assert.equal(rows[2].durationMs, 6399)
})
test(
  'diagnostic pipe rejects unauthenticated capture and respects shutdown',
  { skip: process.platform !== 'win32' },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'cb-pipe-'))
    let captures = 0
    const close = serveDiagnostics(
      dir,
      async () => ({ ok: true }),
      async () => {
        captures++
        return 'image'
      },
    )
    try {
      for (let i = 0; i < 30 && !(await live(dir, 'state')); i++) await new Promise((r) => setTimeout(r, 30))
      assert.deepEqual(await live(dir, 'state'), { ok: true })
      const { name } = JSON.parse(await readFile(join(dir, 'live.json'), 'utf8'))
      await new Promise<void>((resolve) => {
        const s = createConnection('\\\\.\\pipe\\cb-diagnostics-' + name, () => s.write('bad screenshot\n'))
        s.on('error', () => s.destroy())
        s.on('close', () => resolve())
        s.resume()
      })
      assert.equal(captures, 0)
    } finally {
      close()
    }
    assert.equal(await live(dir, 'state'), undefined)
    await rm(dir, { recursive: true, force: true })
  },
)
