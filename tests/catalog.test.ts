import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { catalog, rememberCatalog } from '../src/catalog.js'

async function isolated(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'ClaudeBase-catalog-'))
  const cwd = join(root, 'project')
  const home = join(root, 'config')
  const old = { ...process.env }
  t.after(async () => {
    process.env = old
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 })
  })
  for (const key of Object.keys(process.env))
    if (/^(ANTHROPIC|CLAUDE|VILAO|AWS|GOOGLE|AZURE)|PROXY$|_TOKEN$|_KEY$|SECRET/i.test(key))
      delete process.env[key]
  await mkdir(home)
  await mkdir(join(cwd, '.claude'), { recursive: true })
  Object.assign(process.env, {
    CLAUDE_CONFIG_DIR: home,
    ANTHROPIC_BASE_URL: 'http://127.0.0.1:1',
    ANTHROPIC_API_KEY: 'local-disabled',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    DISABLE_TELEMETRY: '1',
    DISABLE_AUTOUPDATER: '1',
    NO_PROXY: '127.0.0.1',
  })
  return { home, cwd }
}

test('settings preview resolves gateway aliases, capabilities and local skills without exposing secrets', async (t) => {
  const { home, cwd } = await isolated(t)
  await writeFile(
    join(home, 'settings.json'),
    JSON.stringify({
      model: 'opus',
      env: {
        ANTHROPIC_DEFAULT_OPUS_MODEL: 'provider/specific-model-v3',
        ANTHROPIC_DEFAULT_SONNET_MODEL: 'provider/other-v1',
        ANTHROPIC_DEFAULT_OPUS_MODEL_SUPPORTED_CAPABILITIES: 'effort,xhigh_effort',
        ANTHROPIC_DEFAULT_OPUS_MODEL_NAME: 'Work model',
        ANTHROPIC_AUTH_TOKEN: 'do-not-include-in-ipc',
      },
    }),
  )
  const dir = join(cwd, '.claude', 'skills', 'local')
  await mkdir(dir, { recursive: true })
  await writeFile(
    join(dir, 'SKILL.md'),
    '---\nname: project-test\ndescription: Check project\n---\nHidden body',
  )
  await mkdir(join(home, 'commands'))
  await writeFile(join(home, 'commands', 'hidden.md'), '---\nuser-invocable: false\n---\nNo')
  const preview = await catalog(cwd)
  assert.equal(preview.model, 'provider/specific-model-v3')
  assert.deepEqual(preview.models[0], {
    id: preview.model,
    name: 'Work model',
    effort: ['low', 'medium', 'high', 'xhigh'],
  })
  assert(preview.models.some((row) => row.id === 'provider/other-v1'))
  assert(preview.commands.find((c) => c.name === 'project-test' && c.description === 'Check project'))
  assert(!preview.commands.some((c) => c.name === 'hidden'))
  assert(!JSON.stringify(preview).match(/do-not-include|Hidden body/))
  assert(!(await catalog('')).commands.some((c) => c.name === 'project-test'))
})

test('live metadata resolves exact names, separate workspaces, aliases, terminal hints and updates', async (t) => {
  const { cwd } = await isolated(t)
  await writeFile(join(cwd, '.claude', 'settings.json'), JSON.stringify({ model: 'sonnet' }))
  rememberCatalog(cwd, {
    models: [
      {
        value: 'sonnet',
        resolvedModel: 'wire-model-v2',
        description: '',
        displayName: 'Wire',
        supportsEffort: true,
        supportedEffortLevels: ['medium', 'high'],
      },
      { value: 'local', description: '', displayName: 'Small', supportsEffort: false },
    ],
    commands: [
      { name: 'my:task', description: 'Run local tasks', argumentHint: '', aliases: ['shortcut'] },
      { name: 'bad\nname', description: 'cannot insert', argumentHint: '' },
    ],
  })
  rememberCatalog(cwd, {
    model: 'wire-model-v2',
    commands: ['my:task', 'console-only'],
    terminal: ['console-only'],
  })
  const c = await catalog(cwd)
  assert.equal(c.model, 'wire-model-v2')
  assert.deepEqual(c.models.find((m) => m.id === c.model)?.effort, ['medium', 'high'])
  assert.deepEqual(c.models.find((m) => m.id === 'local')?.effort, [])
  assert.equal(c.commands.find((row) => row.name === 'my:task')?.description, 'Run local tasks')
  assert.equal(c.commands.find((row) => row.name === 'console-only')?.terminal, true)
  assert(c.commands.some((row) => row.name === 'shortcut'))
  assert(!c.commands.some((row) => row.name.includes('\n')))
  assert(!(await catalog('')).commands.some((row) => row.name === 'my:task'))
  rememberCatalog(cwd, { commands: ['replacement'] })
  const changed = await catalog(cwd)
  assert(!changed.commands.some((row) => row.name === 'my:task'))
  assert(changed.commands.some((row) => row.name === 'replacement'))
})

test('explicit effort capabilities intersect native reports and model caps, including custom options', async (t) => {
  const { home, cwd } = await isolated(t)
  const env = {
    ANTHROPIC_CUSTOM_MODEL_OPTION: 'gateway/custom',
    ANTHROPIC_CUSTOM_MODEL_OPTION_SUPPORTED_CAPABILITIES: 'effort,xhigh_effort,max_effort',
    ANTHROPIC_DEFAULT_OPUS_MODEL: 'gateway/new',
    ANTHROPIC_DEFAULT_HAIKU_MODEL: 'gateway/unsupported',
    ANTHROPIC_DEFAULT_HAIKU_MODEL_SUPPORTED_CAPABILITIES: 'thinking',
  }
  await writeFile(join(home, 'settings.json'), JSON.stringify({ env, maxEffortLevel: 'high' }))
  rememberCatalog(cwd, {
    models: [
      {
        value: 'gateway/custom',
        description: '',
        displayName: 'Custom',
        supportedEffortLevels: ['xhigh', 'high', 'medium', 'max'],
      },
      {
        value: 'opus',
        resolvedModel: 'gateway/old',
        description: '',
        displayName: 'Previous',
        supportedEffortLevels: ['high'],
      },
    ],
  })
  const rows = (await catalog(cwd)).models
  assert.deepEqual(rows.find((m) => m.id === 'gateway/custom')?.effort, ['medium', 'high'])
  assert.equal(rows.find((m) => m.id === 'gateway/new')?.effort, undefined)
  assert.deepEqual(rows.find((m) => m.id === 'gateway/unsupported')?.effort, [])
})

test(
  'installed CLI initialize without a prompt reports models and commands',
  { skip: process.env.CLAUDEBASE_NATIVE_TEST !== '1', timeout: 25000 },
  async (t) => {
    const { cwd } = await isolated(t)
    const { query } = await import('@anthropic-ai/claude-agent-sdk')
    const { detect } = await import('../src/engine.js')
    const { path } = await detect()
    assert(path)
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)
    // No user message is submitted. The disposable profile points to a
    // non-listening loopback address even if a CLI tries to contact a service.
    async function* empty() {}
    const q = query({
      prompt: empty(),
      options: {
        cwd,
        abortController: controller,
        pathToClaudeCodeExecutable: path,
        promptSuggestions: false,
        persistSession: false,
        permissionMode: 'default',
        settings: { ultracode: true },
        settingsDelivery: 'initialize',
        effort: 'high',
      },
    })
    try {
      const init = await q.initializationResult()
      assert(init.models.length > 0)
      assert(init.commands.length > 0)
      assert(init.settings_applied)
      rememberCatalog(cwd, init)
      const c = await catalog(cwd)
      assert(c.models.length > 0)
      assert(c.commands.some((cmd) => cmd.name === 'context'))
      t.diagnostic(
        'Native metadata • ' +
          init.models.length +
          ' models, ' +
          init.commands.length +
          ' commands, ' +
          init.models.filter((m) => m.supportedEffortLevels?.length).length +
          ' rows with effort levels',
      )
      for await (const e of q) assert(e.type !== 'assistant')
    } finally {
      clearTimeout(timeout)
      q.close()
    }
  },
)
