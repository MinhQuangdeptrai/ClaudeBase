// Direct native invocation vs the exact engine used by the packaged app.
// Runs only this fixed read-only shell probe in a disposable directory.
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { writeFile, mkdtemp, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { respond } from './provider'
import assert from 'node:assert/strict'
const root = await mkdtemp(join(tmpdir(), 'ClaudeBase parity 東京 & '))
const cfg = join(root, 'config'),
  cwd = join(root, 'Orbit')
await mkdir(cfg)
await mkdir(cwd)
const command = String.raw`printf 'BASH=%s\n' "$BASH_VERSION"; pwd; git --version; node --version; printf '%s\n' '東京 · C:\Program Files\Orbit'; command -v python; python --version; rc=$?; printf 'python_exit=%s\n' "$rc"; exit "$rc"`
const lua = process.argv.includes('--lua')
const fixture = join(cwd, 'sample.lua')
if (lua) await writeFile(fixture, 'local function add(a,b)\n  return a-b\nend\n')
let start = 0
function mark(name: string) {
  if (lua) console.log(name, Date.now() - start)
}
let result: string[] = []
const server = createServer(async (req, res) => {
  if (!req.url?.startsWith('/v1/messages')) return void res.writeHead(404).end()
  let raw = ''
  for await (const b of req) raw += b
  const body = JSON.parse(raw)
  if (!body.stream) return void res.writeHead(400).end()
  const last = body.messages.at(-1).content
  const output = Array.isArray(last) && last.find((v: any) => v.type === 'tool_result')
  mark(output ? 'tool received' : 'first request')
  if (output) {
    result.push(JSON.stringify(output.content))
    respond(res, undefined, lua ? 'Return a+b instead.' : 'Probe received.')
  } else
    respond(
      res,
      undefined,
      '',
      lua ? { name: 'Read', input: { file_path: fixture } } : { name: 'Bash', input: { command } },
    )
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
for (const k of Object.keys(process.env))
  if (/^(ANTHROPIC|CLAUDE|VILAO|GOOGLE|AWS|AZURE|ELECTRON)|PROXY$|_KEY$|_TOKEN$|SECRET/i.test(k))
    delete process.env[k]
Object.assign(process.env, {
  CLAUDE_CONFIG_DIR: cfg,
  ANTHROPIC_API_KEY: 'fixture',
  ANTHROPIC_BASE_URL: 'http://127.0.0.1:' + (server.address() as any).port,
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  DISABLE_AUTOUPDATER: '1',
  DISABLE_TELEMETRY: '1',
  CLAUDE_CODE_MAX_RETRIES: '0',
  NO_PROXY: '127.0.0.1',
})
const { Engine, detect } = await import('../src/engine')
const d = await detect()
const model = 'claude-sonnet-4-6',
  prompt = lua ? 'Debug add in sample.lua. Read it once and explain.' : 'Run the fixed compatibility probe.'
try {
  start = Date.now()
  const proc = spawn(
    d.path,
    [
      '-p',
      '--model',
      model,
      '--allowedTools',
      lua ? 'Read' : 'Bash',
      '--output-format',
      'stream-json',
      '--verbose',
      '--',
      prompt,
    ],
    { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 },
  )
  let raw = ''
  proc.stdout.on('data', (x) => (raw += x))
  proc.stderr.resume()
  const [code] = await once(proc, 'exit')
  assert.equal(code, 0)
  assert.equal(result.length, 1)
  mark('native exit')
  if (!lua) assert(raw.includes(JSON.stringify(command)))
  start = Date.now()
  const id = randomUUID()
  await new Promise<void>((resolve, reject) => {
    const engine = new Engine((e) => {
      if (e.type !== 'delta') mark(e.type)
      if (e.type === 'approval')
        engine.approve(
          id,
          e.approval.requestId,
          lua
            ? e.approval.tool === 'Read' && e.approval.input.file_path === fixture
            : e.approval.tool === 'Bash' && e.approval.input.command === command,
        )
      if (e.type === 'end') {
        clearTimeout(timer)
        e.status === 'done' ? resolve() : reject(Error(e.error || e.status))
      }
    })
    const timer = setTimeout(() => engine.stop(id), 30000)
    void engine.run({ id, cwd, model, prompt, mode: 'manual', resume: false }).catch(reject)
  })
  assert.equal(result.length, 2)
  for (const [i, r] of result.entries()) {
    console.log(
      i ? 'ClaudeBase' : 'Direct',
      r
        .replace(/\/c\/Users\/[^/]+/gi, '~')
        .replace(/ClaudeBase parity.*?\/Orbit/g, '<scratch>/Orbit')
        .slice(0, 600),
    )
    assert(
      lua
        ? r.includes('return a-b')
        : r.includes('東京') &&
            r.includes('python_exit=') &&
            r.includes('git version') &&
            r.includes('Orbit'),
    )
  }
  assert.equal(result[0], result[1])
  if (lua && process.argv[3]) {
    const { _electron } = await import('playwright-core')
    const user = join(root, 'userdata')
    await mkdir(user)
    await writeFile(
      join(user, 'preferences.json'),
      JSON.stringify({ roots: [cwd], cwd, selected: {}, interrupted: {}, theme: 'deep', model }),
    )
    const app = await _electron.launch({
      executablePath: (await import('node:path')).resolve(process.argv[3]),
      args: ['--user-data-dir=' + user],
    })
    try {
      const w = await app.firstWindow()
      await w.locator('.connected small').filter({ hasText: /2\.1/ }).waitFor()
      const input = w.getByLabel('Prompt', { exact: true })
      await input.fill(prompt)
      await w.evaluate(() => {
        window.base.onEvent((e) => console.log('event', e.type, Date.now()))
      })
      w.on('console', (msg) => {
        if (msg.text().startsWith('event ')) mark(msg.text().split(' ')[1])
      })
      start = Date.now()
      await input.press('Enter')
      await w.locator('.prose').getByText('Return a+b instead.').waitFor({ timeout: 20000 })
      mark('packaged rendered')
      assert.equal(result[2], result[0])
    } finally {
      await app.close()
    }
  }
} finally {
  server.closeAllConnections()
  server.close()
  await rm(root, { force: true, recursive: true, maxRetries: 5, retryDelay: 200 })
}
