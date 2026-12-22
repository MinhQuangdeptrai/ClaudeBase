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
let hold = false
const held: (() => void)[] = []
const server = createServer(async (req, res) => {
  if (!req.url?.startsWith('/v1/messages')) return void res.writeHead(404).end()
  let raw = ''
  for await (const chunk of req) raw += chunk
  const body = JSON.parse(raw)
  if (!body.stream) return void res.writeHead(400).end()
  const text = JSON.stringify(body.messages)
  requests.push(text)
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
try {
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
  await cli('native-orbit')
  await wait(() => requests.some((t) => t.includes('native-orbit')))
  assert(requests.some((t) => t.includes('native-orbit') && t.includes('Review the interface')))
  await w.waitForTimeout(1600)
  await snap('native')
  await button('Chat').click()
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
    await w.locator('.bar').getByText(name, { exact: true }).waitFor()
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
} catch (e) {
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
  await snap('error')
  throw e
} finally {
  held.splice(0).forEach((f) => f())
  await app.close()
  server.closeAllConnections()
  server.close()
  await rm(root, { force: true, recursive: true, maxRetries: 7, retryDelay: 200 })
}
