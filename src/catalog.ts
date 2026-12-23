import {
  resolveSettings,
  type ModelInfo,
  type Settings,
  type SlashCommand,
} from '@anthropic-ai/claude-agent-sdk'
import { lstat, open, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { redact } from './redact.js'
import type { Effort } from './shared'

export interface Catalog {
  initialized?: boolean
  model: string
  models: { id: string; name: string; effort?: Effort[]; locked?: boolean; adaptive?: boolean }[]
  gateway?: string
  commands: { name: string; description: string; terminal: boolean }[]
  note?: string
}

type Metadata = {
  models?: readonly ModelInfo[]
  commands?: readonly (SlashCommand | string)[]
  terminal?: readonly string[]
  model?: string
}
type Cached = {
  models: ModelInfo[]
  commands: Map<string, string>
  terminal: Set<string>
  model: string
}
const live = new Map<string, Cached>()
const checking = new Map<string, Promise<ModelInfo[] | undefined>>()
const levels: Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']
const families = ['opus', 'sonnet', 'haiku', 'fable']
const clean = (value: unknown, limit = 240) =>
  typeof value === 'string'
    ? redact(value.slice(0, limit))
        .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
        .trim()
    : ''
function modelId(value: unknown) {
  return typeof value === 'string' &&
    /^[\w.:/\[\]-]{1,180}$/.test(value) &&
    !value.startsWith('-') &&
    value === redact(value)
    ? value
    : ''
}
function commandName(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^[\p{L}\p{N}_.:@/-]{1,180}(?: \(MCP\))?$/u.test(value) ||
    value !== redact(value)
  )
    return ''
  const name = value.replace(/^\//, '')
  return name.startsWith('__') || name === 'workflow-launch-exec' ? '' : name
}

// Only copy whitelisted display fields. The SDK's full initialization data
// includes private account information and must not be retained or sent over IPC.
export function rememberCatalog(cwd: string, meta: Metadata) {
  const state: Cached = live.get(cwd) ?? { models: [], commands: new Map(), terminal: new Set(), model: '' }
  if (meta.models) {
    state.models = meta.models.slice(0, 1024).map((m) => ({
      value: modelId(m.value),
      resolvedModel: modelId(m.resolvedModel),
      displayName: clean(m.displayName, 180),
      description: '',
      supportsEffort: m.supportsEffort,
      supportsAdaptiveThinking: m.supportsAdaptiveThinking,
      supportedEffortLevels: m.supportedEffortLevels?.filter((e) => levels.includes(e)),
    }))
    if (meta.commands) state.commands.clear()
  }
  if (meta.model) state.model = modelId(meta.model)
  if (meta.terminal) state.terminal = new Set(meta.terminal.map(commandName))
  if (meta.commands) {
    const next = new Map<string, string>()
    for (const c of meta.commands.slice(0, 4096)) {
      const name = commandName(typeof c === 'string' ? c : c.name)
      if (!name) continue
      if (typeof c === 'string') next.set(name, state.commands.get(name) || '')
      else {
        next.set(name, clean(c.description))
        for (const alias of c.aliases ?? []) {
          const key = commandName(alias)
          if (key && !next.has(key)) next.set(key, 'Alias for /' + name)
        }
      }
    }
    if (!meta.model) state.commands = next
    else for (const [name, description] of next) state.commands.set(name, description)
  }
  live.delete(cwd)
  live.set(cwd, state)
  if (live.size > 12) live.delete(live.keys().next().value!)
}

function models(settings: Settings, state?: Cached): Pick<Catalog, 'model' | 'models'> {
  const env = (key: string) => settings.env?.[key] ?? process.env[key]
  const rows = new Map<string, Catalog['models'][number]>()
  const resolved = new Map<string, string>()
  for (const m of state?.models ?? []) if (m.resolvedModel) resolved.set(m.value, m.resolvedModel)
  for (const alias of families) {
    const id = modelId(env('ANTHROPIC_DEFAULT_' + alias.toUpperCase() + '_MODEL'))
    if (id) resolved.set(alias, id)
  }
  function add(raw: unknown, label?: unknown) {
    const key = modelId(raw)
    const id = resolved.get(key) || key
    if (!id || id === 'default') return
    const old = rows.get(id)
    rows.set(id, { id, name: clean(label, 180) || old?.name || id })
  }
  const requested =
    modelId(env('ANTHROPIC_MODEL')) || modelId(settings.model) || modelId(env('ANTHROPIC_DEFAULT_MODEL'))
  const model = resolved.get(requested) || requested || resolved.get('default') || state?.model || ''
  add(model)
  if (!settings.modelPicker?.replaceBuiltInOptions) {
    for (const m of state?.models ?? []) {
      const id = resolved.get(m.value) || m.resolvedModel || m.value
      add(id, m.displayName)
    }
    for (const alias of families) {
      const key = 'ANTHROPIC_DEFAULT_' + alias.toUpperCase() + '_MODEL'
      if (resolved.has(alias) || !state?.models.length) add(alias, env(key + '_NAME'))
    }
    add(env('ANTHROPIC_CUSTOM_MODEL_OPTION'), env('ANTHROPIC_CUSTOM_MODEL_OPTION_NAME'))
    for (const id of settings.availableModels ?? []) add(id)
    add(state?.model)
  }
  for (const row of settings.modelPicker?.options ?? []) add(row.model, row.label)
  const pins = [
    ...families.map((a) => 'ANTHROPIC_DEFAULT_' + a.toUpperCase() + '_MODEL'),
    'ANTHROPIC_CUSTOM_MODEL_OPTION',
  ]
  for (const row of rows.values()) {
    // Match resolved IDs, never transfer a previous alias's metadata to a new deployment.
    const live = state?.models.find(
      (m) =>
        (m.resolvedModel || m.value) === row.id &&
        (m.supportsEffort === false || m.supportedEffortLevels !== undefined),
    )
    const pin = pins.find((key) => env(key) === row.id && env(key + '_SUPPORTED_CAPABILITIES') !== undefined)
    const caps = pin
      ? env(pin + '_SUPPORTED_CAPABILITIES')
          ?.split(',')
          .map((s) => s.trim())
      : undefined
    const reported = live?.supportsEffort === false ? [] : live?.supportedEffortLevels
    const cap = settings.modelSettings?.[row.id]?.maxEffortLevel ?? settings.maxEffortLevel
    if (live?.supportsAdaptiveThinking === true || caps?.includes('adaptive_thinking')) row.adaptive = true
    if (reported || caps)
      row.effort = levels.filter(
        (level, index) =>
          (!reported || reported.includes(level)) &&
          (!caps ||
            (caps.includes('effort') &&
              ((level !== 'xhigh' && level !== 'max') || caps.includes(level + '_effort')))) &&
          (!cap || index <= levels.indexOf(cap)),
      )
    if (settings.lockedEffortLevel) row.locked = true
  }
  return { model, models: [...rows.values()] }
}

const quick = {
  context: 'Inspect context usage',
  compact: 'Compact the conversation',
  usage: 'Inspect session usage',
  cost: 'Alias for /usage',
  effort: 'Check effort with /effort status',
  init: 'Create project guidance',
  'code-review': 'Review changes',
  'security-review': 'Review changes for security issues',
}
const consoleCommands = {
  model: 'Open the native model picker',
  mcp: 'Manage MCP servers',
  skills: 'Browse loaded skills',
  hooks: 'Inspect hooks',
  permissions: 'Manage permission rules',
  agents: 'Manage agents',
  plugin: 'Manage plugins',
  config: 'Edit Claude Code preferences',
  status: 'Check configuration',
  doctor: 'Check the installation',
  login: 'Sign in',
  resume: 'Resume in Claude Code',
  memory: 'Manage memory files',
  help: 'List native commands',
  clear: 'Start fresh in the native console',
  'add-dir': 'Allow another directory for this terminal session',
  autocompact: 'Adjust the context compaction threshold',
  branch: 'Branch a conversation in the terminal',
  changelog: 'Browse release notes',
  diff: 'Inspect the project changes in Claude Code',
  export: 'Export the terminal conversation',
  plan: 'Open native plan mode',
  rewind: 'Review a checkpoint before restoring it',
  tasks: 'Inspect background work and subagents',
  theme: 'Change the appearance of the Claude terminal',
  sandbox: 'Manage the native sandbox if available',
}

// Until Claude Code reports the actual command inventory, offer a limited
// preview of directly installed skills. Never evaluate skill body text.
async function localSkills(dir: string) {
  const result = new Map<string, string>()
  if (!(await lstat(dir).catch(() => null))?.isDirectory()) return result
  for (const kind of ['skills', 'commands']) {
    const base = join(dir, kind)
    if (!(await lstat(base).catch(() => null))?.isDirectory()) continue
    const files = (await readdir(base, { withFileTypes: true }).catch(() => [])).slice(0, 512)
    for (let i = 0; i < files.length; i += 12)
      await Promise.all(
        files.slice(i, i + 12).map(async (f) => {
          const skill = kind === 'skills'
          if (skill ? !f.isDirectory() : !f.isFile() || !f.name.endsWith('.md')) return
          const path = skill ? join(base, f.name, 'SKILL.md') : join(base, f.name)
          try {
            if (!(await lstat(path)).isFile()) return
            const file = await open(path, 'r')
            const buffer = Buffer.alloc(4096)
            let text = ''
            try {
              const { bytesRead } = await file.read(buffer)
              text = buffer.toString('utf8', 0, bytesRead)
            } finally {
              await file.close()
            }
            const headers = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)?.[1] || ''
            if (/^user-invocable:\s*false\s*$/m.test(headers)) return
            const field = (key: string) =>
              new RegExp('^' + key + ':[ \\t]*(.*)$', 'm')
                .exec(headers)?.[1]
                .trim()
                .replace(/^["']|["']$/g, '')
            const name = commandName(skill ? field('name') || f.name : f.name.slice(0, -3))
            if (name && !result.has(name))
              result.set(name, clean(field('description')) || 'Local Claude Code skill')
          } catch {
            /* Missing or unreadable metadata is omitted. */
          }
        }),
      )
  }
  return result
}

export async function gateway(cwd: string) {
  try {
    const { effective } = await resolveSettings({ cwd })
    return new URL(effective.env?.ANTHROPIC_BASE_URL || process.env.ANTHROPIC_BASE_URL || '').hostname
  } catch {
    return ''
  }
}
export async function catalog(
  cwd: string,
  inspect?: (cwd: string) => Promise<ModelInfo[] | undefined>,
): Promise<Catalog> {
  let settings: Settings = {}
  let note = ''
  try {
    const resolved = await resolveSettings(cwd ? { cwd } : { settingSources: ['user'] })
    settings = resolved.effective
  } catch {
    note = 'Could not read Claude Code settings. '
  }
  if (inspect && !live.get(cwd)?.models.length) {
    const pending =
      checking.get(cwd) ??
      inspect(cwd)
        .catch(() => undefined)
        .finally(() => checking.delete(cwd))
    checking.set(cwd, pending)
    const rows = await pending
    if (rows?.length && !live.get(cwd)?.models.length) rememberCatalog(cwd, { models: rows })
  }
  const state = live.get(cwd)
  const commands = new Map<string, Catalog['commands'][number]>()
  const add = (name: string, description: string, terminal = false) => {
    if (name)
      commands.set(name, {
        name,
        description: description || commands.get(name)?.description || '',
        terminal,
      })
  }
  for (const [name, description] of Object.entries(quick)) add(name, description)
  for (const [name, description] of Object.entries(consoleCommands)) add(name, description, true)
  if (state?.commands.size) {
    for (const [name, description] of state.commands)
      add(name, description, state.terminal.has(name) || Object.hasOwn(consoleCommands, name))
    for (const name of state.terminal) add(name, '', true)
  } else {
    note += 'Local preview. Claude Code reports additional commands and model capabilities on the first turn.'
    const roots = [process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')]
    if (cwd) roots.unshift(join(cwd, '.claude'))
    for (const group of await Promise.all(roots.map(localSkills)))
      for (const [name, description] of [...group].sort(([a], [b]) => a.localeCompare(b)))
        add(name, description, Object.hasOwn(consoleCommands, name))
  }
  let gateway = ''
  try {
    gateway = new URL(settings.env?.ANTHROPIC_BASE_URL || process.env.ANTHROPIC_BASE_URL || '').hostname
  } catch {}
  return {
    gateway,
    ...models(settings, state),
    initialized: !!state?.models.length,
    commands: [...commands.values()],
    note: note || undefined,
  }
}
