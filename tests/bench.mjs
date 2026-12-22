import { _electron as electron } from 'playwright-core'
import { spawn, execFileSync, execFile } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createInterface } from 'node:readline'
import { randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { promisify } from 'node:util'
import assert from 'node:assert/strict'
const [exe, out = '.test/bench.json'] = process.argv.slice(2)
const root = await mkdtemp(join(tmpdir(), 'ClaudeBase-perf-')),
  cwd = join(root, 'Orbit'),
  user = join(root, 'user'),
  cfg = join(root, 'config')
const project = join(cfg, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'))
for (const p of [cwd, user, project]) await mkdir(p, { recursive: true })
execFileSync('git', ['init', '-b', 'main', '-q'], { cwd, windowsHide: true })
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([k]) => !/^(ANTHROPIC|CLAUDE|AWS|GOOGLE|AZURE|VILAO|ELECTRON)|PROXY$|_TOKEN$|_KEY$|SECRET/i.test(k),
  ),
)
const cli = join(process.env.USERPROFILE, '.local/bin/claude.exe'),
  model = 'claude-sonnet-4-6',
  prompt = 'Report progress for the benchmark.'
const result = {
  version: execFileSync(cli, ['--version'], { encoding: 'utf8' }).trim(),
  model,
  native: [],
  desktop: [],
}
const now = Date.now
let at = 0,
  requests = 0,
  agents = false,
  children = 0,
  peak = 0
const server = createServer(async (req, res) => {
  if (req.url === '/page') {
    res.end('<title>Benchmark</title><b>Loopback page</b>')
    return
  }
  if (!req.url?.startsWith('/v1/messages')) {
    res.writeHead(404).end()
    return
  }
  let raw = ''
  for await (const b of req) raw += b
  const body = JSON.parse(raw)
  if (!body.stream) {
    res.writeHead(400).end()
    return
  }
  const n = ++requests
  if (n === 1) {
    at = now()
    assert.equal(body.model, model)
    assert(raw.includes(prompt))
  }
  const task = agents && n === 1,
    child =
      agents &&
      n > 1 &&
      !raw.includes('tool_result":') &&
      !body.messages.some((m) => m.content?.some?.((c) => c.type === 'tool_result'))
  if (child) {
    children++
    peak = Math.max(peak, children)
  }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
  function send(type, obj = {}) {
    res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...obj }) + '\n\n')
  }
  send('message_start', {
    message: {
      id: 'msg_' + randomUUID(),
      type: 'message',
      role: 'assistant',
      model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 15, output_tokens: 1 },
    },
  })
  for (let i = 0; i < (task ? 2 : 1); i++) {
    send('content_block_start', {
      index: i,
      content_block: task
        ? { type: 'tool_use', name: 'Agent', id: 'toolu_' + randomUUID(), input: {} }
        : { type: 'text', text: '' },
    })
    if (task)
      send('content_block_delta', {
        index: i,
        delta: {
          type: 'input_json_delta',
          partial_json: JSON.stringify({
            subagent_type: 'Explore',
            description: 'Inspect fixture ' + i,
            prompt: 'Answer with status ' + i + ' only, no tools.',
          }),
        },
      })
    else
      for (let j = 0; j < 80; j++) {
        send('content_block_delta', { index: i, delta: { type: 'text_delta', text: 'Tick ' + j + ' ' } })
        await sleep(24)
      }
    send('content_block_stop', { index: i })
  }
  send('message_delta', {
    delta: { stop_reason: task ? 'tool_use' : 'end_turn', stop_sequence: null },
    usage: { output_tokens: 240 },
  })
  send('message_stop')
  res.end()
  if (child) children--
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
Object.assign(env, {
  ANTHROPIC_MODEL: model,
  CLAUDE_CONFIG_DIR: cfg,
  ANTHROPIC_API_KEY: 'fixture',
  ANTHROPIC_BASE_URL: 'http://127.0.0.1:' + server.address().port,
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  DISABLE_TELEMETRY: '1',
  DISABLE_AUTOUPDATER: '1',
  NO_PROXY: '127.0.0.1',
})
const p95 = (values) => values.sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1]
const nativeSample = async (pid) => {
  const { stdout } = await promisify(execFile)(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      '$p=Get-Process -Id ' +
        pid +
        '; if($p){$cpu=$p.CPU; Start-Sleep -Milliseconds 500; $p.Refresh(); Write-Output ([Math]::Round($p.WorkingSet64 / 1MB)); Write-Output ([Math]::Round(100*($p.CPU-$cpu)/0.5,1))}',
    ],
    { windowsHide: true },
  )
  const [MiB, oneCorePct] = stdout.trim().split(/\s+/).map(Number)
  return { MiB, oneCorePct }
}
async function native() {
  requests = 0
  const start = now(),
    cp = spawn(
      cli,
      [
        '--print',
        '--output-format',
        'stream-json',
        '--verbose',
        '--include-partial-messages',
        '--model',
        model,
        prompt,
      ],
      { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
    )
  const spawned = now(),
    ticks = []
  let init, usage
  for await (const line of createInterface({ input: cp.stdout })) {
    const m = JSON.parse(line)
    if (m.subtype === 'init') init = now()
    if (m.event?.delta?.text) {
      ticks.push(now())
      usage ??= nativeSample(cp.pid)
    }
  }
  assert(ticks.length)
  return {
    spawnMs: spawned - start,
    initMs: init - start,
    ttftMs: ticks[0] - start,
    providerMs: at - start,
    updates: ticks.length,
    p95GapMs: p95(ticks.slice(1).map((t, i) => t - ticks[i])),
    cpu: await usage,
    requests,
  }
}
async function history(label) {
  const id = randomUUID()
  let prev = null
  const lines = Array.from({ length: 1200 }, (_, i) => {
    const type = i % 2 ? 'assistant' : 'user',
      uuid = randomUUID()
    const text =
      label +
      ' ' +
      i +
      (i % 2
        ? '\n\n**Details**\n\n| File | State |\n|---|---|\n| a.ts | OK |\n\n' +
          'Some words here. '.repeat(100)
        : '')
    const row = {
      cwd,
      type,
      uuid,
      parentUuid: prev,
      sessionId: id,
      isSidechain: false,
      timestamp: new Date(Date.now() - 200000 + i).toISOString(),
      message: { role: type, content: i % 2 ? [{ type: 'text', text }] : text },
    }
    prev = uuid
    return JSON.stringify(row)
  })
  await writeFile(join(project, id + '.jsonl'), lines.join('\n') + '\n')
}
let app
async function desktop(pass) {
  const t = now()
  app = await electron.launch({
    executablePath: resolve(exe),
    args: ['--user-data-dir=' + user],
    env,
    timeout: 30000,
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(20000)
  await w.locator('textarea').waitFor()
  const d = { startupMs: now() - t }
  const metrics = () =>
    app.evaluate(({ app, webContents }) => {
      const ps = app.getAppMetrics()
      return {
        count: ps.length,
        web: webContents.getAllWebContents().length,
        MiB: Math.round(ps.reduce((s, p) => s + p.memory.workingSetSize, 0) / 1024),
        pct: +ps.reduce((s, p) => s + p.cpu.percentCPUUsage, 0).toFixed(2),
      }
    })
  await w
    .locator('.connected small')
    .filter({ hasText: /2\.1\./ })
    .waitFor()
  await w.locator('nav').getByText('Alpha 0', { exact: true }).waitFor()
  await sleep(500)
  await metrics()
  await sleep(1600)
  d.idle = await metrics()
  for (const [name, key] of [
    ['Alpha', 'historyMs'],
    ['Bravo', 'switchMs'],
    ['Alpha', 'cachedMs'],
  ]) {
    const row = w.locator('nav').getByText(name + ' 0', { exact: true })
    const a = now()
    await row.click()
    await w
      .locator('.messages')
      .getByText(name + ' 1199', { exact: false })
      .first()
      .waitFor()
    await w.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    d[key] = now() - a
  }
  await w.locator('aside .new').click()
  await app.evaluate(() => {
    const proto = process.getBuiltinModule('child_process').ChildProcess.prototype,
      original = proto.spawn
    proto.spawn = function (o) {
      if (/supervisor\.exe$/i.test(o.file)) globalThis.lastSpawn = Date.now()
      return original.call(this, o)
    }
  })
  async function turn(team) {
    requests = 0
    agents = team
    peak = 0
    await w.locator('textarea').fill(prompt)
    await w.evaluate(() => {
      const data = (window.stats = { ticks: [], input: [] })
      document.querySelector('textarea').addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'Enter') data.start = Date.now()
        },
        { once: true, capture: true },
      )
      if (window.base?.onEvent)
        data.off = window.base.onEvent((e) => {
          if (e.type === 'delta') (data.events ??= []).push(Date.now())
        })
      let prev = ''
      const ob = new MutationObserver(() => {
        const text = document.querySelector('.partial')?.textContent
        if (text && text !== prev) {
          prev = text
          data.ticks.push(Date.now())
        }
      })
      ob.observe(document.querySelector('.conversation'), {
        subtree: true,
        childList: true,
        characterData: true,
      })
      data.ob = ob
    })
    await w.locator('textarea').press('Enter')
    await w.waitForFunction(
      () =>
        window.stats.ticks.length > 0 ||
        window.stats.events?.length > 0 ||
        document.querySelector('.approve') ||
        document.querySelector('.usage'),
      null,
      { timeout: 40000 },
    )
    if (await w.locator('.approve').count()) throw Error('unexpected permission prompt')
    const lat = []
    for (let i = 0; i < 12; i++) {
      const start = performance.now()
      await w.locator('textarea').press('a')
      lat.push(Math.round(performance.now() - start))
      await sleep(38)
    }
    const active = await metrics()
    await w
      .locator('.usage')
      .filter({ hasText: /Complete/ })
      .waitFor({ timeout: 45000 })
    const data = await w.evaluate(() => {
      const { ticks, start, ob } = window.stats
      ob.disconnect()
      window.stats.off?.()
      return { ticks: ticks.length ? ticks : window.stats.events || [], start, rendered: ticks.length }
    })
    const { ticks, start } = data
    const spawnMs = (await app.evaluate(() => globalThis.lastSpawn)) - start
    await w.locator('textarea').fill('')
    return {
      spawnMs,
      providerMs: at - start,
      ttftMs: ticks[0] - start,
      updates: data.rendered,
      deltaEvents: ticks.length,
      p95GapMs: p95(ticks.slice(1).map((t, i) => t - ticks[i])),
      inputP95: p95(lat),
      active,
      requests,
      peakChildren: peak,
    }
  }
  Object.assign(d, await turn(false))
  if (pass) {
    await w.locator('aside .new').click()
    const st = now()
    const team = turn(true)
    while (peak < 2 && now() - st < 5000) await sleep(80)
    d.teamDuring = await metrics()
    d.agentsActive = await w.locator('.team .agent[data-status=running]').count()
    await sleep(500)
    await w.screenshot({ path: '.test/team.png' })
    d.team = await team
    if (exe.includes('1.4') || exe.includes('1.5'))
      await w.locator('.trace[aria-expanded=false]').last().click()
    d.agentsDone = await w.locator('.team .agent[data-status=completed]').count()
    await w.screenshot({ path: '.test/team-end.png' })
    if (exe.includes('1.3') || exe.includes('1.4') || exe.includes('1.5')) {
      assert.equal(d.agentsActive, 2)
      assert.equal(d.agentsDone, 2)
      await w.locator('.team>summary').click()
      assert.equal(await w.locator('.agent:visible').count(), 0)
      await w.locator('.team>summary').click()
      await w.locator('.agent>summary').first().click()
      await w.locator('.agent[open] p').first().waitFor()
    }
    const open = async (name) => {
      await w.getByTitle('Open in panel').click()
      await w.locator('.panelmenu button').filter({ hasText: name }).first().click()
    }
    await open('Browser')
    await w.getByLabel('Website address').fill(env.ANTHROPIC_BASE_URL + '/page')
    await w.getByLabel('Website address').press('Enter')
    await sleep(850)
    d.browser = await metrics()
    await open('Terminal')
    await w.locator('.xterm-rows').filter({ hasText: 'PS ' }).waitFor()
    d.terminalAndBrowser = await metrics()
  }
  await app.close()
  app = null
  return d
}
try {
  for (let i = 0; i < 2; i++) {
    const r = await native()
    result.native.push(r)
    console.log('native', r)
  }
  await history('Alpha')
  await history('Bravo')
  for (let i = 0; i < 2; i++) {
    await writeFile(
      join(user, 'preferences.json'),
      JSON.stringify({ roots: [cwd], cwd, selected: {}, interrupted: {}, theme: 'dark', model }),
    )
    const r = await desktop(i)
    console.log('desktop', r)
    result.desktop.push(r)
  }
  await writeFile(out, JSON.stringify(result, null, 2) + '\n')
} catch (e) {
  console.log((await app?.windows()[0]?.locator('body').innerText())?.slice(-550))
  throw e
} finally {
  await app?.close().catch(() => {})
  server.closeAllConnections()
  server.close()
  await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 })
}
