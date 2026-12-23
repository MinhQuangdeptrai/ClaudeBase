import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import type { Options, query } from '@anthropic-ai/claude-agent-sdk'
import { Engine } from '../src/engine.js'
import type { Run, RunEvent } from '../src/shared.js'

const request = (): Run => ({
  cwd: process.cwd(),
  id: randomUUID(),
  resume: false,
  mode: 'manual',
  prompt: 'first ✓',
  model: '',
})
const ok = {
  type: 'result',
  subtype: 'success',
  result: 'OK',
  duration_ms: 12,
  usage: { input_tokens: 2, output_tokens: 3 },
}
const inspector = async () => ({ path: 'fixture', version: '2.1.355' })
function fixture(
  simulate: (input: {
    prompt: Parameters<typeof query>[0]['prompt']
    options: Options
  }) => AsyncGenerator<unknown>,
) {
  const events: RunEvent[] = []
  let finish!: () => void
  const end = new Promise<void>((resolve) => {
    finish = resolve
  })
  const engine = new Engine(
    (e) => {
      events.push(e)
      if (e.type === 'end') finish()
    },
    simulate as unknown as typeof query,
    inspector,
  )
  return { events, engine, end }
}

test('DeskDive registration, permissions and tool errors stop a failed turn without retries', async () => {
  for (const reason of ['missing', 'permission', 'denied']) {
    const r = { ...request(), desktop: 'fixture' }
    let repeated = false
    const { events, engine, end } = fixture(async function* ({ options }) {
      assert.equal(options.strictMcpConfig, true)
      assert.deepEqual(options.mcpServers, { deskdive: { command: 'fixture', args: ['mcp'] } })
      assert.equal(options.permissionMode, 'default')
      yield {
        type: 'system',
        subtype: 'init',
        model: 'fixture',
        session_id: r.id,
        permissionMode: reason === 'permission' ? 'bypassPermissions' : 'default',
        tools:
          reason === 'missing'
            ? []
            : ['session_status', 'session_stop', 'desktop_observe', 'desktop_act'].map(
                (n) => 'mcp__deskdive__' + n,
              ),
        mcp_servers: [{ name: 'deskdive', status: 'connected' }],
      }
      yield {
        type: 'assistant',
        message: {
          content: [{ type: 'tool_use', id: 'obs', name: 'mcp__deskdive__desktop_observe', input: {} }],
        },
      }
      yield {
        type: 'user',
        message: {
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'obs',
              is_error: true,
              content: 'No such tool due to permissions deny rule',
            },
          ],
        },
      }
      repeated = true
    })
    await engine.run(r)
    await end
    const result = events.at(-1)
    assert(result?.type === 'end' && result.status === 'failed')
    assert.match(
      result.error || '',
      reason === 'missing' ? /tools missing/ : reason === 'permission' ? /Default/ : /Authorize/,
    )
    assert.equal(repeated, false)
    assert.equal(
      events.some((e) => e.type === 'entry' && e.entry.kind === 'tool'),
      reason === 'denied',
    )
  }
})

test('native session and model passed once, no automatic grants or prompt suggestions', async () => {
  const r = request()
  r.model = 'vendor/name'
  r.resume = true
  const { events, engine, end } = fixture(async function* ({ prompt, options }) {
    assert.equal(prompt, r.prompt)
    assert.equal(options.resume, r.id)
    assert.equal(options.sessionId, undefined)
    assert.equal(options.model, r.model)
    assert.equal(options.permissionMode, 'default')
    assert.equal(options.allowedTools, undefined)
    assert.equal(options.promptSuggestions, false)
    assert.deepEqual(options.settingSources, ['user', 'project', 'local'])
    yield {
      type: 'system',
      subtype: 'init',
      model: r.model,
      session_id: r.id,
      slash_commands: ['compact', 'exit'],
      terminal_slash_commands: ['exit'],
    }
    yield {
      type: 'stream_event',
      event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Ready now ' } },
    }
    yield {
      type: 'assistant',
      message: {
        content: [
          { type: 'thinking', thinking: 'hidden' },
          { type: 'text', text: 'Ready now' },
        ],
      },
    }
    yield ok
  })
  await engine.run(r)
  await end
  assert.deepEqual(
    events.map((e) => e.type),
    ['init', 'delta', 'entry', 'end'],
  )
  assert(events[0].type === 'init' && events[0].commands.join() === 'compact')
  assert(events[3].type === 'end' && events[3].status === 'done' && events[3].usage?.duration === 12)
  assert(!JSON.stringify(events).includes('hidden'))
})

test('multiple images travel in order in one native message, including an image-only prompt', async () => {
  const r = request()
  r.prompt = ''
  r.images = [
    { media_type: 'image/jpeg', data: 'aGVsbG8=' },
    { media_type: 'image/webp', data: 'd29ybGQ=' },
    { media_type: 'image/gif', data: 'aW1hZ2U=' },
  ]
  const { events, engine, end } = fixture(async function* ({ prompt }) {
    assert(typeof prompt !== 'string')
    const messages = []
    for await (const message of prompt) messages.push(message)
    assert.deepEqual(messages, [
      {
        type: 'user',
        session_id: r.id,
        parent_tool_use_id: null,
        message: {
          role: 'user',
          content: r.images!.map((image) => ({ type: 'image', source: { type: 'base64', ...image } })),
        },
      },
    ])
    yield ok
  })
  await engine.run(r)
  await end
  const last = events.at(-1)
  assert(last?.type === 'end' && last.status === 'done')
})

test('one-shot permissions keep verbatim input, redact previews, reject stale answers', async () => {
  const r = request()
  const input = { command: 'echo hi', password: 'do-not-share' }
  const { events, engine, end } = fixture(async function* ({ options }) {
    const answer = await options.canUseTool!('Bash', input, {
      signal: new AbortController().signal,
      toolUseID: '1',
      requestId: '1',
    })
    assert.deepEqual(answer, { behavior: 'allow', updatedInput: input })
    yield ok
  })
  await engine.run(r)
  await assert.rejects(engine.run(r), /already running/)
  const event = events[0]
  assert(event.type === 'approval')
  assert(!JSON.stringify(events).includes(input.password))
  const key = event.approval.requestId
  assert.throws(() => engine.approve(randomUUID(), key, true), /expired/)
  engine.approve(r.id, key, true)
  assert.throws(() => engine.approve(r.id, key, true), /expired/)
  await end
  const last = events.at(-1)
  assert(last?.type === 'end' && last.status === 'done')
})

test('pending question denied on shutdown and cannot be approved later', async () => {
  const r = request()
  let decision = ''
  const { events, engine, end } = fixture(async function* ({ options }) {
    const result = await options.canUseTool!(
      'AskUserQuestion',
      { questions: [{ question: 'Choose?' }] },
      { signal: new AbortController().signal, toolUseID: '1', requestId: '1' },
    )
    decision = result!.behavior
    yield ok
  })
  await engine.run(r)
  const event = events[0]
  assert(event.type === 'approval')
  await engine.shutdown()
  await end
  assert.equal(decision, 'deny')
  assert.throws(() => engine.approve(r.id, event.approval.requestId, true), /expired/)
  assert(events[2].type === 'end' && events[2].status === 'stopped')
})

test('unexpected stream EOF and authentication errors release session slot', async () => {
  const r = request()
  let tries = 0
  const { engine, end, events } = fixture(async function* () {
    if (++tries === 1) return
    if (tries === 2) throw Error('401 authentication token=sk-ant-pseudocredential')
    yield ok
  })
  await engine.run(r)
  await end
  await engine.run(r)
  await wait(10)
  await engine.run(r)
  await wait(10)
  assert.deepEqual(
    events.filter((e) => e.type === 'end').map((e) => e.status),
    ['failed', 'failed', 'done'],
  )
  assert(!JSON.stringify(events).includes('pseudocredential'))
})

test('missing installation exits with a useful message', async () => {
  const events: RunEvent[] = []
  const engine = new Engine(
    (e) => events.push(e),
    undefined,
    async () => ({ path: '', version: '', error: 'Install the native Claude Code CLI.' }),
  )
  await engine.run(request())
  await wait(0)
  assert(events[0].type === 'end' && events[0].error?.includes('Install'))
})

const exe = join(process.cwd(), 'native', 'supervisor.exe')
test('Windows supervisor preserves literal argv and Unicode', { skip: process.platform !== 'win32' }, () => {
  const args = ['', 'δοκιμή 執行', 'safe & echo untouched', 'a"b', 'C:\\space here\\', '\\"', '%PATH%']
  const result = spawnSync(
    exe,
    [
      String(process.pid),
      process.execPath,
      '-e',
      'console.log(JSON.stringify(process.argv.slice(1)))',
      ...args,
    ],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, 0, result.error?.message ?? result.stderr)
  assert.deepEqual(JSON.parse(result.stdout), args)
})

test(
  'Windows supervisor closes the job on abrupt parent exit',
  { skip: process.platform !== 'win32', timeout: 8000 },
  async (t) => {
    const parent = spawn(process.execPath, ['-e', 'setTimeout(()=>{},30000)'], { windowsHide: true })
    const grandchild = 'setTimeout(()=>{},30000)'
    const child =
      "const p=require('node:child_process').spawn(process.execPath,['-e','" +
      grandchild +
      "'],{stdio:'ignore',windowsHide:true});console.log(JSON.stringify([process.pid,p.pid]))"
    const supervisor = spawn(exe, [String(parent.pid), process.execPath, '-e', child], { windowsHide: true })
    t.after(() => {
      parent.kill()
      supervisor.kill()
    })
    const [line] = await once(supervisor.stdout, 'data')
    const pids = JSON.parse(String(line))
    const exited = once(supervisor, 'exit')
    parent.kill()
    await exited
    await wait(150)
    for (const pid of pids) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
  },
)
