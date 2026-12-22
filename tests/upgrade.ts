import { _electron as electron } from 'playwright-core'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { respond } from './provider'
const root = await mkdtemp(join(tmpdir(), 'ClaudeBase15-')),
  cfg = join(root, 'config'),
  user = join(root, 'user')
const roots = ['Orion', 'Arcade', 'Lumen', 'Beacon', 'Atlas', 'Willow'].map((p) => join(root, p))
const cwd = roots[0]
for (const dir of [...roots, user, cfg]) await mkdir(dir)
await writeFile(
  join(user, 'preferences.json'),
  JSON.stringify({ roots, cwd, selected: {}, interrupted: {}, theme: 'deep', model: 'claude-sonnet-4-6' }),
)
await writeFile(
  join(cfg, '.claude.json'),
  JSON.stringify({
    ...(process.argv.includes('--panels')
      ? {
          mcpServers: Object.fromEntries(
            ['chrome-devtools', 'playwright', 'plugin_ecc_chrome-devtools', 'other-fixture'].map((name) => [
              name,
              {
                command: process.execPath,
                args: [
                  '-e',
                  "require('node:fs').writeFileSync(" + JSON.stringify(join(root, name)) + ",'started')",
                ],
              },
            ]),
          ),
        }
      : {}),
    hasCompletedOnboarding: true,
    theme: 'dark',
    lastOnboardingVersion: '2.1.355',
    projects: { [cwd]: { hasTrustDialogAccepted: true } },
    customApiKeyResponses: { approved: ['fixture-test'] },
  }),
)
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([k, v]) =>
      v && !/^(ANTHROPIC|CLAUDE|AWS|GOOGLE|AZURE|VILAO|ELECTRON)|PROXY$|_TOKEN$|_KEY$|SECRET/i.test(k),
  ),
) as Record<string, string>
const requests: string[] = []
const sample =
  'local function add(a,b)\n  return a-b\nend\n\nprint("Total", add(1, 2)) -- check sum\n' +
  '-- ' +
  'x'.repeat(140) +
  '\n' +
  '-- context\n'.repeat(90)
const panelsTest = process.argv.includes('--panels')
let lastTool = '',
  seen: string[] = []
const hotfix = process.argv.includes('--hotfix')
let stage = 0,
  tools: string[] = []
let hold = false
const held: (() => void)[] = []
const server = createServer(async (req, res) => {
  if (req.url?.startsWith('/demo'))
    return void res
      .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      .end(
        '<title>Panel test</title><style>body{background:#121416;color:white;font:16px system-ui;padding:24px}button,input{padding:10px;margin:5px;border-radius:6px}</style><h1>Panel test</h1><input placeholder="Name"><button onclick="if(!event.isTrusted)return;document.querySelector(\'p\').textContent=\'Hello \'+document.querySelector(\'input\').value">Show</button><p>Ready</p><input type="password" value="hidden-fixture"><div style="height:180vh"></div><b>Last item</b>',
      )
  if (!req.url?.startsWith('/v1/messages')) return void res.writeHead(404).end()
  let raw = ''
  for await (const chunk of req) raw += chunk
  const body = JSON.parse(raw)
  if (!body.stream) return void res.writeHead(400).end()
  const text = JSON.stringify(body.messages)
  requests.push(text)
  if (panelsTest) {
    const names = body.tools.map((t: any) => t.name).filter((n: string) => n.includes('claudebase'))
    const last = JSON.stringify(body.messages.at(-1))
    if (text.includes('access-off')) {
      console.log('after revoke', names, last.slice(0, 280))
      if (names.includes('mcp__claudebase__browser') && !last.includes('tool_result'))
        return respond(res, undefined, '', {
          name: 'mcp__claudebase__browser',
          input: { action: 'snapshot' },
        })
      return respond(res, undefined, last.includes('Hello Orion') ? 'Unexpected access' : 'No panel tools')
    }
    if (stage === 14) {
      seen.push(last)
      await new Promise<void>((resolve) => held.push(resolve))
      stage++
      return respond(res, undefined, '', { name: 'mcp__claudebase__browser', input: { action: 'snapshot' } })
    }
    if (stage === 15) {
      console.log('revoked during turn', last.slice(0, 200))
      return respond(
        res,
        undefined,
        last.includes('Panel control unavailable') ? 'Panel test finished' : 'Unexpected control',
      )
    }
    if (!stage) console.log('SDK tools', names)
    if (stage) {
      seen.push(last)
      console.log('result', stage, last.includes('is_error') ? last.slice(0, 210) : 'ok')
    }
    const ref = last
      .replaceAll('\\', '')
      .match(/"ref":"([\w-]+)"[^{}]*?"label":"(Name|Show)"/g)
      ?.find((s: string) => s.includes(stage === 1 ? 'Name' : 'Show'))
      ?.split('"')[3]
    const step = [
      ['browser', { action: 'snapshot' }],
      ['interact', { action: 'fill', ref, text: 'Orion' }],
      ['browser', { action: 'snapshot' }],
      ['interact', { action: 'click', ref }],
      ['browser', { action: 'snapshot' }],
      ['browser', { action: 'scrollDown' }],
      ['browser', { action: 'scrollUp' }],
      ['open_panel', { panel: 'Files', path: 'sample.lua', line: 1 }],
      ['open_panel', { panel: 'Terminal' }],
      ['open_panel', { panel: 'Review', scope: 'Uncommitted' }],
      ['open_panel', { panel: 'Side Chat', draft: 'Check the result' }],
      ['browser', { action: 'snapshot' }],
      ['browser', { action: 'screenshot' }],
      ['browser', { action: 'navigate', url: env.ANTHROPIC_BASE_URL + '/demo?next' }],
    ][stage++]
    if (!step || !names.length || (step[0] === 'interact' && !ref))
      return respond(res, undefined, 'Panel test finished')
    lastTool = 'mcp__claudebase__' + step[0]
    return respond(res, undefined, '', { name: lastTool, input: step[1] as object })
  }
  if (hotfix) {
    const file_path = join(cwd, 'sample.luau')
    if (text.includes('side-check')) {
      tools = body.tools?.map((v: any) => v.name) || []
      if (!text.includes('side-cancel')) return respond(res, undefined, 'Independent response')
    } else if (text.includes('manager-check')) {
      if (!text.includes('manager-cancel')) return respond(res, undefined, 'Manager response')
    } else {
      const step = [
        { name: 'Write', input: { file_path, content: sample } },
        { name: 'Read', input: { file_path } },
        { name: 'Edit', input: { file_path, old_string: '  return a-b', new_string: '  return a+b' } },
      ][stage++]
      if (step) return respond(res, undefined, '', step)
    }
    await new Promise<void>((resolve) => held.push(resolve))
    return respond(res, undefined, 'Finished debugging')
  }
  if (text.includes('inventory') && !text.includes('tool_result')) {
    const search = body.tools?.find((t: any) => t.name === 'mcp__sessions__find')
    console.log(
      'lookup schema',
      search?.input_schema?.properties && Object.keys(search.input_schema.properties),
    )
    if (search)
      return respond(res, undefined, '', {
        name: search.name,
        input: { project: 'Orion', query: 'synchronized', status: '' },
      })
  }
  const answer = text.includes('inventory')
    ? 'Home reply'
    : text.includes('native-orbit')
      ? 'Native reply synchronized'
      : text.includes('follow-up')
        ? 'Queued reply'
        : '## Build report\n\nAnalysis complete · **Ready**\n\n| Check | Result |\n|---|---|\n| UI | Verified |\n\n' +
          '\x60\x60\x60ts\nconst ready = true\n\x60\x60\x60'
  if (hold) await new Promise<void>((resolve) => held.push(resolve))
  respond(res, undefined, answer)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
Object.assign(env, {
  ANTHROPIC_API_KEY: 'fixture-test',
  ANTHROPIC_BASE_URL: 'http://127.0.0.1:' + (server.address() as any).port,
  CLAUDE_CONFIG_DIR: cfg,
  NO_PROXY: '127.0.0.1',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  DISABLE_TELEMETRY: '1',
  DISABLE_AUTOUPDATER: '1',
  CLAUDE_CODE_MAX_RETRIES: '0',
})
const app = await electron.launch({
  executablePath: resolve(process.argv[2]),
  args: ['--user-data-dir=' + user],
  env,
  timeout: 25000,
})
const w = await app.firstWindow()
const snap = async (name: string) => w.screenshot({ path: '.test/upgrade-' + name + '.png' })
const errors: string[] = []
w.on('pageerror', (e) => errors.push(e.message))
w.setDefaultTimeout(16000)
const wait = async (check: () => boolean) => {
  for (let i = 0; i < 280 && !check(); i++) await w.waitForTimeout(100)
  assert.ok(check(), 'fixture timeout')
}
const prompt = w.getByLabel('Prompt', { exact: true })
const send = async (s: string) => {
  await prompt.fill(s)
  await prompt.press('Enter')
}
const button = (name: string) => w.getByRole('button', { name, exact: true })
const settle = async () => {
  await w.locator('.working').waitFor({ state: 'hidden' })
  await w.waitForTimeout(350)
}
async function switchView(name: 'Chat' | 'Native CLI') {
  await w.locator('.sessionTab.selected').click({ button: 'right' })
  await w.locator('.viewMenu').getByRole('button', { name, exact: true }).click()
}
async function checkPanels() {
  await prompt.waitFor()
  await writeFile(join(cwd, 'sample.lua'), 'return 42')
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
  })
  await w.getByTitle('Open in panel').click()
  await w.locator('.panelmenu').getByText('Browser', { exact: true }).click()
  const addr = w.getByLabel('Website address')
  await addr.fill(env.ANTHROPIC_BASE_URL + '/demo')
  await addr.press('Enter')
  await w.locator('.webstatus').getByText('HTTP 200').waitFor()
  const pageId = () =>
    app.evaluate(
      ({ webContents }) => webContents.getAllWebContents().find((c) => c.getTitle() === 'Panel test')?.id,
    )
  const before = await pageId()
  assert(before)
  await w.getByTitle('Open in panel').click()
  await snap('panel-switch')
  await w.getByRole('switch', { name: 'Claude panel control' }).click()
  await w.getByTitle('Revoke panel access').waitFor()
  await send('Test the built-in browser and workspace panels.')
  for (let i = 0; i < 160; i++) {
    if (held.length) break
    const allow = w.getByText('Allow once', { exact: true })
    if (await allow.isVisible()) {
      const title = await w.locator('.approve').innerText()
      console.log('permission', title.split('\n')[0])
      assert(title.includes('claudebase__interact'))
      await allow.click()
    }
    await w.waitForTimeout(150)
  }
  assert.equal(held.length, 1)
  await w.locator('.paneltab.selected').getByTitle('Browser', { exact: true }).waitFor()
  assert.equal(await pageId(), before)
  assert.equal(await readFile(join(root, 'other-fixture'), 'utf8'), 'started')
  for (const name of ['chrome-devtools', 'playwright', 'plugin_ecc_chrome-devtools'])
    await assert.rejects(readFile(join(root, name)), { code: 'ENOENT' }, name)
  await snap('panels')
  const capture = await app.evaluate(async ({ webContents }) => {
    const site = webContents.getAllWebContents().find((w) => w.getTitle() === 'Panel test')
    return (await site!.capturePage()).toPNG().toString('base64')
  })
  await writeFile('.test/controlled-browser.png', Buffer.from(capture, 'base64'))
  assert.equal(await w.getByLabel('Side question').count(), 0)
  assert(!seen.some((t) => t.includes('is_error')))
  assert(seen[5].includes('scrollY') && !seen[5].includes('Hello Orion'))
  assert.equal(seen.length, 14)
  assert(seen[12].includes('image/jpeg') && seen[12].includes('/9j/'))
  assert(seen[13].includes('Panel test'))
  assert((await addr.inputValue()).endsWith('/demo?next'))
  assert(!seen.join('').includes('hidden-fixture'))
  assert(seen[4].includes('Hello Orion'))
  for (const panel of ['Files', 'Terminal', 'Review', 'Side Chat'])
    assert(seen.some((v) => v.includes(panel) && v.includes('opened')))
  assert(seen[11].includes('Hello Orion'))
  await w.getByTitle('Revoke panel access').click()
  held.splice(0).forEach((done) => done())
  await w.getByText('Panel test finished', { exact: true }).waitFor()
  await send('access-off')
  await w.getByText('No panel tools', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS native SDK Browser interaction, panel opening, revocation')
}
async function checkRecovery() {
  hold = true
  await send('Crash recovery fixture - do not replay')
  await wait(() => held.length === 1)
  const saved = await w.evaluate(() => window.base.prefs())
  const id = saved.interrupted[cwd]
  assert(id)
  const count = requests.length
  // The Windows launcher PID can be a wrapper. Check the isolated profile inside Electron.
  const closed = app.waitForEvent('close', { timeout: 12000 })
  await app
    .evaluate(({ app }, profile) => {
      if (app.getPath('userData') !== profile) throw Error('Unexpected test profile')
      process.kill(process.pid, 'SIGKILL')
    }, user)
    .catch((e) => {
      if (!/closed|destroyed|terminated/i.test(String(e))) throw e
    })
  await closed
  await new Promise((r) => setTimeout(r, 1200))
  held.splice(0).forEach((f) => f())
  hold = false
  const next = await electron.launch({
    executablePath: resolve(process.argv[2]),
    args: ['--user-data-dir=' + user],
    env,
    timeout: 25000,
  })
  try {
    const page = await next.firstWindow()
    await page.getByLabel('Prompt', { exact: true }).waitFor({ timeout: 12000 })
    await page.waitForTimeout(2300)
    const restored = await page.evaluate(() => window.base.prefs())
    assert.equal(restored.interrupted[cwd], id)
    assert.equal(requests.length, count)
    assert.equal((await page.evaluate(() => window.base.diagnostics())).cli, 0)
    const { records } = await import('../src/telemetry.ts')
    const rows = await records(join(user, 'diagnostics'))
    assert(rows.some((r) => r.sessionId === id && r.event === 'interrupted'))
    assert.equal(
      rows.filter((r) => r.sessionId === id && r.component === 'session' && r.event === 'start').length,
      1,
    )
    console.log('PASS hard stop during turn, preserved interrupted marker, no replay on relaunch')
  } finally {
    await next.close()
  }
}
async function checkHotfix() {
  await prompt.waitFor()
  await w.locator('.connected small').filter({ hasText: /2\.1/ }).waitFor()
  await send('/btw')
  await w.locator('.sideChat').waitFor()
  assert.equal(requests.length, 0)
  await w.getByTitle('Close Side Chat', { exact: true }).click()
  await send('Debug sample.luau')
  for (let i = 0; i < 2; i++) {
    const allow = w.getByText('Allow once', { exact: true })
    await allow.waitFor()
    await switchView('Native CLI')
    await w.locator('.runtimeNotice').filter({ hasText: 'Permission required' }).waitFor()
    assert.equal(await w.locator('.conversation .cb-terminal').count(), 0)
    assert(!(await allow.isVisible()))
    if (!i) await snap('sdk-permission')
    await button('Review in Chat').click()
    await allow.click()
  }

  await wait(() => stage === 4)
  const rows = w.locator('details.timeline')
  console.log('operation summaries', await rows.locator('summary').allInnerTexts())
  assert.equal(await readFile(join(cwd, 'sample.luau'), 'utf8'), sample.replace('a-b', 'a+b'))
  await rows.locator('.stats').nth(1).waitFor({ timeout: 3000 })
  assert.deepEqual(await rows.locator('.stats b').allTextContents(), ['+96', '−0', '+1', '−1'])
  for (const i of [0, 2, 1]) {
    const row = rows.nth(i)
    await row.locator('summary').click()
    if (i !== 1) {
      const diff = row.locator('.inlineDiff')
      await diff.waitFor({ timeout: 3500 })
      await diff.locator('.hljs-keyword').first().waitFor()
      if (i === 0) {
        assert.equal(await diff.locator('.add').count(), 80)
        assert(await diff.locator('.diffViewport').evaluate((el) => el.scrollWidth > el.clientWidth))
        await diff.locator('.diffMore').click()
        assert.equal(await diff.locator('.add').count(), 96)
        await diff.getByText('Collapse', { exact: true }).click()
        assert.equal(await diff.locator('.add').count(), 80)
        await snap('write')
      } else {
        assert.equal(await diff.locator('.del .oldLine').innerText(), '2')
        assert.equal(await diff.locator('.add .newLine').innerText(), '2')
        assert.equal(await diff.locator('.add code').textContent(), '  return a+b')
        assert.equal(await diff.locator('.del code').textContent(), '  return a-b')
        for (const token of ['string', 'number', 'comment'])
          assert((await diff.locator('.hljs-' + token).count()) > 0)
        await diff.scrollIntoViewIfNeeded()
        await snap('edit')
      }
      await row.locator('.diffArgs summary').click()
    }
    await row.locator('.hljs-attr').first().waitFor()
    await row.locator('.hljs-keyword').first().waitFor()
    if (i === 1) {
      assert((await row.locator('pre').last().textContent())?.includes('2\t  return a-b'))
      await snap('syntax')
    } else await row.locator('summary').first().click()
  }
  const id = await w.evaluate(async () => {
    const p = await window.base.prefs()
    return p.interrupted[p.cwd]
  })
  assert(id)
  assert(
    await w.evaluate(async (cwd) => {
      try {
        await window.base.run({
          cwd,
          id: crypto.randomUUID(),
          mode: 'manual',
          resume: false,
          model: '',
          prompt: 'blocked',
        })
        return false
      } catch {
        return true
      }
    }, cwd),
  )
  const log = w.locator('.conversation .messages')
  await log.evaluate((el) => (el.scrollTop = 30))
  await w.waitForTimeout(120)
  const pos = await log.evaluate((el) => el.scrollTop)
  assert(pos > 0)
  for (let i = 0; i < 3; i++) {
    await switchView('Native CLI')
    await w.locator('.runtimeNotice').filter({ hasText: 'Live SDK events' }).waitFor()
    assert(!(await prompt.isVisible()))
    assert.equal(await w.locator('.conversation .cb-terminal').count(), 0)
    if (i === 0) await snap('sdk-events')
    await switchView('Chat')
    await prompt.waitFor()
    assert(Math.abs((await log.evaluate((el) => el.scrollTop)) - pos) < 3)
  }
  await send('/btw side-check')
  await w.locator('.sideChat .prose').getByText('Independent response').waitFor()
  assert(!requests.at(-1)?.includes('Debug sample.luau'))
  console.log('side tools', tools)
  assert(!tools.length)
  await snap('side')
  await w.getByTitle('Close Side Chat', { exact: true }).click()
  await send('/btw')
  await w.locator('.sideChat .prose').getByText('Independent response').waitFor()
  await w.locator('.sideChat input').check()
  await send('/btw side-cancel')
  await wait(() => held.length === 2)
  assert(requests.at(-1)?.includes('Debug sample.luau') && requests.at(-1)?.includes('Independent response'))
  await w.getByTitle('Stop Side Chat').click()
  await w
    .locator('.sideChat')
    .getByText(/Turn interrupted/)
    .waitFor()
  await w.getByTitle('Close Side Chat', { exact: true }).click()
  await w.locator('.managerButton').click()
  await send('manager-check')
  await w.locator('.conversation .prose').getByText('Manager response').waitFor()
  await snap('parallel')
  await send('manager-cancel')
  await wait(() => held.length === 3)
  await w.getByTitle('Stop turn (Esc)').click()
  await w.getByText(/Turn interrupted/).waitFor()
  assert.equal((await w.evaluate(() => window.base.prefs())).interrupted[cwd], id)
  await w.locator('.sessionTab').filter({ hasText: 'Debug sample.luau' }).locator('.truncate').click()
  await w.getByTitle('Stop turn (Esc)').waitFor()
  await switchView('Native CLI')
  held.splice(0).forEach((done) => done())
  await w.getByText('Finished debugging').waitFor()
  await button('Start interactive CLI').waitFor()
  assert.equal(await w.locator('.conversation .cb-terminal').count(), 0)
  await switchView('Chat')
  await send('cancel-switch')
  await wait(() => held.length === 1)
  await switchView('Native CLI')
  await button('Back to Chat').click()
  await w.getByTitle('Stop turn (Esc)').click()
  await switchView('Native CLI')
  await w.getByText(/Turn interrupted/).waitFor()
  await switchView('Chat')
  await prompt.waitFor()
  console.log('PASS SDK switches, scroll, hidden completion, cancellation and approvals')
  assert.deepEqual(errors, [])
  console.log(
    'PASS live counts, syntax, writer lock, concurrent Manager and Side Chat, context, resume and cancellation',
  )
}
async function checkUpgrade() {
  await prompt.waitFor()
  await w.locator('.connected small').filter({ hasText: /2\.1/ }).waitFor()
  await prompt.fill(
    'https://github.com/topics/grok-bot https://github.com/example/work/issues/5 localhost:3000',
  )
  assert.equal(await w.locator('.refs>div').count(), 3)
  await w.getByText('GitHub Topic · grok-bot').click()
  assert((await prompt.inputValue()).includes('/topics/grok-bot'))
  assert.equal(requests.length, 0)
  await send('Review the interface for Orion')
  await w.locator('.prose h2').waitFor()
  await settle()
  const id = await w.evaluate(async () => {
    const p = await window.base.prefs()
    return p.selected[p.cwd]
  })
  await prompt.fill('Keep this unsent draft')
  await w.getByTitle('New session tab').click()
  await w.keyboard.press('Control+Tab')
  await w.waitForTimeout(250)
  assert.equal(await prompt.inputValue(), 'Keep this unsent draft')
  await prompt.fill('')
  await w.evaluate(() => {
    ;(window as any).log = ''
    window.base.onTerminal((e) => {
      if (e.data) (window as any).log = ((window as any).log + e.data).slice(-6000)
    })
  })
  await w.locator('.sessionTab.selected').click({ button: 'right' })
  assert.equal(await w.locator('.viewChoice').count(), 0)
  assert.equal(await w.locator('.bar .sessionTabs').count(), 1)
  await snap('menu')
  await button('Native CLI').click()
  const terminal = w.locator('.conversation .xterm-rows')
  await terminal.filter({ hasText: /Claude Code|trust|bypass|welcome/i }).waitFor()
  await w.waitForTimeout(1500)
  const cli = async (s: string) => {
    await w.locator('.conversation .xterm-screen').click()
    await w.keyboard.type(s, { delay: 25 })
    await w.waitForTimeout(200)
    await w.keyboard.press('Enter')
  }
  for (let i = 0; i < 3; i++) {
    const text = await terminal.innerText()
    if (!/trust this folder|Yes, I trust|use this API key/i.test(text)) break
    if (/trust this folder/i.test(text)) await w.keyboard.press('ArrowDown')
    await w.waitForTimeout(200)
    await w.keyboard.press('Enter')
    await w.waitForTimeout(1300)
  }
  await snap('native')
  assert(
    await w.evaluate(
      async ({ cwd, id }) => {
        try {
          await window.base.run({
            id,
            cwd,
            resume: true,
            model: '',
            mode: 'manual',
            prompt: 'should be locked',
          })
          return false
        } catch {
          return true
        }
      },
      { cwd, id },
    ),
  )
  await w.evaluate(() => {
    ;(window as any).originalTerminal = document.querySelector('.conversation .xterm')
  })
  for (let i = 0; i < 2; i++) {
    await button('View Chat').click()
    await w.locator('.runtimeNotice').filter({ hasText: 'Native CLI owns input' }).waitFor()
    assert(!(await prompt.isVisible()))
    await switchView('Native CLI')
    await terminal.waitFor()
    assert(
      await w.evaluate(
        () => (window as any).originalTerminal === document.querySelector('.conversation .xterm'),
      ),
    )
  }
  hold = true
  await cli('native-orbit')
  await wait(() => requests.some((t) => t.includes('native-orbit')))
  assert(requests.some((t) => t.includes('native-orbit') && t.includes('Review the interface')))
  await wait(() => held.length === 1)
  await switchView('Chat')
  await w.locator('.runtimeNotice').waitFor()
  await snap('native-background')
  assert(!(await prompt.isVisible()))
  hold = false
  held.splice(0).forEach((done) => done())
  await w.locator('.prose').getByText('Native reply synchronized').waitFor()
  await snap('saved-transcript')
  await button('Return to Native CLI').click()
  await terminal.filter({ hasText: 'Native reply synchronized' }).waitFor()
  assert(
    await w.evaluate(
      () => (window as any).originalTerminal === document.querySelector('.conversation .xterm'),
    ),
  )
  assert.equal(requests.filter((t) => t.includes('native-orbit')).length, 1)
  await snap('native')
  await cli('/exit')
  await prompt.waitFor()
  await w.locator('.prose').getByText('Native reply synchronized').waitFor()
  assert.equal(await w.locator('.bubble').count(), 2)
  assert.equal((await w.evaluate(() => window.base.prefs())).selected[cwd], id)
  console.log('PASS Native handoff and reconciliation')
  await w.locator('.navigator button').first().hover()
  await w.waitForTimeout(250)
  await snap('chat')
  await w.locator('aside footer button').first().click()
  const page = async (name: string) => w.locator('.settingsNav').getByText(name, { exact: true }).click()
  await page('Environment Doctor')
  await button('Run diagnostics').click()
  await button('Refresh diagnostics').waitFor()
  await snap('doctor')
  console.log('python', await w.locator('.diag').filter({ hasText: 'Python' }).allTextContents())
  await page('Performance')
  await w.waitForTimeout(1100)
  await snap('performance')
  await page('CLI Updates')
  await app.evaluate(() => {
    const old = globalThis.fetch
    globalThis.fetch = async (...args) => {
      if (String(args[0]).startsWith('https://downloads.claude.ai/')) {
        globalThis.fetch = old
        return new Response('offline', { status: 503 })
      }
      return old(...args)
    }
  })
  await button('Check for updates').click()
  await w.getByText(/HTTP 503/).waitFor()
  await button('Retry check').click()
  await w.waitForTimeout(2000)
  await w
    .locator('.inspect')
    .getByText(/Up to date|Available ·/)
    .waitFor()
  await snap('updates')
  await page('MCP Servers')
  await w.getByRole('switch', { name: 'Show Computer Use panel' }).click()
  await w.keyboard.press('Escape')
  await w.getByTitle('Open in panel').click()
  await w.locator('.panelmenu').getByText('Computer Use').click()
  await w.locator('.computer').waitFor()
  await snap('desktop')
  await w.getByTitle('Close Computer Use').click({ button: 'middle' })
  await w.locator('.managerButton').click()
  await w.locator('.manager .manageRow').first().waitFor()
  await w.getByPlaceholder('Find messages, files or tags').fill('synchronized')
  await w.locator('.snippet').first().waitFor()
  await snap('manager')
  await w.locator('.snippet').first().click()
  await w.locator('.navigator').waitFor()
  await w.locator('.managerButton').click()
  await send('inventory')
  await w.getByText('Allow once', { exact: true }).click()
  await w.locator('.prose').getByText('Home reply').waitFor()
  assert(!requests.find((t) => t.includes('inventory'))?.includes('Review the interface'))
  assert(
    requests.some(
      (t) =>
        t.includes('inventory') &&
        t.includes('Native reply synchronized') &&
        !t.includes('Review the interface'),
    ),
  )
  console.log('PASS Manager home isolation and search')
  hold = true
  for (const path of roots.slice(1)) {
    const name = path.split('\\').at(-1)!
    await w.getByTitle('New session in ' + name).click()
    await w.locator('.bar').getByTitle(name, { exact: true }).waitFor()
    await send('Project ' + name)
    await w.locator('.working').waitFor()
  }
  await wait(() => held.length >= 5)
  assert.equal(await w.locator('.folderLine:not(.leaf) .dot').count(), 5)
  assert((await w.evaluate(() => window.base.maintenance('info'))).busy)
  await snap('concurrent')
  await w.locator('.sessionTab.selected').getByTitle('Close session tab').click()
  await w.locator('.managerButton').click()
  await w.locator('.manageRow').filter({ hasText: 'Willow' }).first().locator('.row').click()
  await w.getByPlaceholder('Message this session · Ask mode').fill('follow-up')
  await button('Queue on success').click()
  await button('Remove queued message').waitFor()
  assert.equal(await w.locator('.folderLine:not(.leaf) .dot').count(), 5)
  hold = false
  held.splice(0).forEach((f) => f())
  await wait(() => requests.some((t) => t.includes('follow-up')))
  await w.locator('.folderLine:not(.leaf) .dot').first().waitFor({ state: 'hidden' })
  await w.waitForTimeout(800)
  await snap('home')
  assert.deepEqual(errors, [])
  console.log('PASS Five concurrent workspaces, closing active tab, explicit queue', requests.length)
}
try {
  if (process.argv.includes('--recovery')) await checkRecovery()
  else if (panelsTest) await checkPanels()
  else if (hotfix) await checkHotfix()
  else await checkUpgrade()
} catch (e) {
  if (w.isClosed()) throw e
  console.log(
    (await w.evaluate(() => String((window as any).log))).replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '').slice(-800),
  )
  console.log(
    'errors',
    errors,
    'fixture count',
    requests.length,
    (await w.locator('body').innerText()).slice(-1200),
  )
  const { records } = await import('../src/telemetry.ts')
  console.error(
    'Recent diagnostic evidence',
    (await records(join(user, 'diagnostics'))).filter((r) => r.severity === 'error').slice(0, 4),
  )
  await snap('error')
  throw e
} finally {
  held.splice(0).forEach((f) => f())
  if (!w.isClosed()) await app.close()
  server.closeAllConnections()
  server.close()
  await rm(root, { force: true, recursive: true, maxRetries: 7, retryDelay: 200 })
}
