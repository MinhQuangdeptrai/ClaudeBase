import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'
import { join, basename, isAbsolute } from 'node:path'
import { realpathSync, statSync } from 'node:fs'
import { redact } from './redact'
import { trace } from './telemetry'
import { hasSwarmCommand, swarmPrompt } from './swarm'

export type AgyRow = {
  link?: string
  id: string
  cwd: string
  native?: string
  model?: string
  effort?: string
  efforts?: Record<string, string>
  permissionMode?: AgyPermissionMode
  state: 'running' | 'done' | 'failed' | 'stopped' | 'interrupted'
}
export type AgyEvent = {
  runtime: 'agy'
  id: string
  execution: string
  type: 'user' | 'assistant' | 'tool' | 'permission' | 'model' | 'ready' | 'configuration'
  text: string
  key?: string
  configuration?: AgyConfiguration
}
export type AgyRequest = {
  contextOptions?: import('./continuity').ContextOptions
  adopt?: string
  link?: string
  id: string
  execution: string
  cwd: string
  prompt?: string
  model?: string
  effort?: string
  configure?: true
  imageIds?: string[]
  swarm?: true
  permissionMode?: AgyPermissionMode
}
export type AgyPermissionMode = 'default' | 'auto' | 'full-access'
export const validAgyPermission = (mode: unknown): mode is AgyPermissionMode =>
  mode === 'default' || mode === 'auto' || mode === 'full-access'
type AgyOption = { value: string; name: string }
type AgySelect = { id: string; currentValue: string; options: AgyOption[] }
export type AgyConfiguration = {
  model?: AgySelect
  effort?: AgySelect
  permission?: AgySelect
  swarm?: boolean
}

export function agyConfiguration(options: unknown): AgyConfiguration {
  const read = (id: string) => {
    if (!Array.isArray(options)) return
    const choice = options.find((o) => o?.id === id && o.type === 'select')
    if (typeof choice?.currentValue !== 'string' || !Array.isArray(choice.options)) return
    const values: AgyOption[] = []
    for (const option of choice.options.slice(0, 150)) {
      if (
        typeof option?.value === 'string' &&
        /^[\w./:-]{1,120}$/.test(option.value) &&
        typeof option.name === 'string'
      )
        values.push({ value: option.value, name: redact(option.name).slice(0, 100) })
    }
    if (!values.some((o) => o.value === choice.currentValue)) return
    return { id, currentValue: choice.currentValue, options: values }
  }
  return { model: read('model'), effort: read('thought_level'), permission: read('mode') }
}

const skipPermissions = '--dangerously-skip-permissions'
export function agyAcpArgs(mode: AgyPermissionMode) {
  return ['acp', '--stdio', ...(mode === 'full-access' ? [skipPermissions] : [])]
}

export function agyTerminalArgs(row: AgyRow) {
  const args = ['--conversation', row.native!]
  if (row.model && /^[\w./:\[\]-]{1,180}$/.test(row.model) && !row.model.startsWith('-'))
    args.push('--model', row.model)
  // CLI 1.6.3 documents these literals. ACP can also return Extra,
  // which has no verified equivalent in the CLI flags.
  if (row.effort && ['none', 'low', 'medium', 'high', 'xhigh', 'max'].includes(row.effort))
    args.push('--effort', row.effort)
  if (row.permissionMode === 'auto') args.push('--mode', 'auto')
  if (row.permissionMode === 'full-access') args.push(skipPermissions)
  return args
}
export const validId = (x: unknown): x is string =>
  typeof x === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(x)
export function claudeEnv(env: NodeJS.ProcessEnv = process.env) {
  return Object.fromEntries(
    Object.entries(env).filter(([key]) => !/^(AGY_|ANTIGRAVITY_|GEMINI_API_KEY$)/i.test(key)),
  )
}
export function agyEnv(env = process.env) {
  return Object.fromEntries(
    Object.entries(env).filter(([key]) =>
      /^(path|pathext|comspec|systemroot|windir|temp|tmp|appdata|localappdata|userprofile|homedrive|homepath|home|programfiles(?:\(x86\))?|programdata|username|computername|systemdrive|lang|processor_architecture|number_of_processors|public|term|colorterm|allusersprofile)$/i.test(
        key,
      ),
    ),
  )
}
export function locateAgy(override = '', env = process.env) {
  const candidates = override
    ? [override]
    : [
        join(env.LOCALAPPDATA || '', 'agy', 'bin', 'agy.exe'),
        ...(env.PATH || '')
          .split(';')
          .filter(isAbsolute)
          .map((p) => join(p, 'agy.exe')),
      ]
  for (const path of candidates)
    try {
      if (!isAbsolute(path) || !/^[a-z]:\\/i.test(path)) continue
      const exe = realpathSync(path)
      if (basename(exe).toLowerCase() === 'agy.exe' && statSync(exe).isFile()) return exe
    } catch {}
  throw Error('Antigravity unavailable. Choose agy.exe under Settings → Antigravity.')
}
export function loadedModel(
  saved: string | undefined,
  models?: {
    currentModelId?: string
    availableModels?: { modelId: string }[]
  },
) {
  return saved && models?.availableModels?.some((m) => m.modelId === saved) ? saved : models?.currentModelId
}
export async function agyInfo(override: string, models = false) {
  const path = locateAgy(override)
  const run = async (arg: string) =>
    (
      await promisify(execFile)(path, [arg], {
        cwd: join(path, '..'),
        windowsHide: true,
        env: agyEnv(),
        timeout: 15000,
        maxBuffer: 256000,
      })
    ).stdout.trim()
  try {
    const version = (await run('--version')).match(/\b\d+\.\d+\.\d+\b/)?.[0]
    if (!version) throw Error()
    const options = models
      ? (await run('models'))
          .split(/\r?\n/)
          .map((t) => t.split('\t'))
          .filter(([id, name]) => name && /^[\w./:-]{1,120}$/.test(id))
          .slice(0, 150)
          .map(([id, name]) => ({ id, name: redact(name).slice(0, 100) }))
      : []
    return { version, path, models: options }
  } catch {
    throw Error(
      models
        ? 'Antigravity model discovery failed. Check native login or connectivity.'
        : 'Antigravity version check failed.',
    )
  }
}
export function describeFailure(message: string) {
  if (/login|sign.?in|unauth|credential|authenticat|401/i.test(message))
    return 'Antigravity authentication required. Run agy login separately.'
  if (/quota|429|resource.exhausted/i.test(message)) return 'Antigravity quota exhausted or rate limited.'
  if (/not found|unknown session/i.test(message))
    return 'Antigravity conversation unavailable. Check account and workspace.'
  if (/image|vision|media type/i.test(message))
    return 'Antigravity could not process this image. Check the selected model and attachment format.'
  if (/ECONNREFUSED|ENOTFOUND|connection|timed out|TLS/i.test(message))
    return 'Antigravity could not reach its provider. Check the connection and try again.'
  return 'Antigravity request failed. Check native login, permissions and connection.'
}
const supervisor = join(
  /[\\/]app\.asar[\\/]/.test(import.meta.dirname) ? process.resourcesPath : join(import.meta.dirname, '..'),
  'native',
  'supervisor.exe',
)
export type ImageBlock = { media_type: string; data: string }
export class AgyTurn {
  private abort = new AbortController()
  private reply?: { key: string; answer: (yes: boolean) => void }
  cancel() {
    this.abort.abort()
  }
  approve(key: string, yes: boolean) {
    if (!this.reply || key !== this.reply.key) throw Error('Expired Antigravity approval.')
    this.reply.answer(yes)
  }
  async run(
    path: string,
    request: AgyRequest,
    row: AgyRow,
    save: () => void,
    emit: (e: AgyEvent) => void,
    images: ImageBlock[] = [],
  ) {
    const { id, execution, cwd, prompt, model, effort, configure, swarm } = request
    const fields = { runtime: 'agy' as const, sessionId: id, taskId: execution, correlationId: execution }
    const signal = this.abort.signal
    const permission = request.permissionMode ?? row.permissionMode ?? 'default'
    const child = spawn(supervisor, [String(process.pid), path, ...agyAcpArgs(permission)], {
      cwd,
      env: agyEnv(),
      windowsHide: true,
      stdio: 'pipe',
      shell: false,
    })
    child.stderr.resume()
    let seq = 0,
      loading = true,
      pending = '',
      bytes = 0,
      ended = false
    let waiting: { id: number; resolve: (v: any) => void; reject: (e: Error) => void } | undefined
    const fail = (msg: string) => {
      waiting?.reject(Error(msg))
      child.kill()
    }
    const closed = new Promise<void>((resolve) => {
      child.once('spawn', () => trace('cli', 'spawn', fields))
      child.once('error', () => fail('Could not launch Antigravity.'))
      child.once('close', (code) => {
        ended = true
        trace('cli', code === 0 || signal.aborted ? 'exit' : 'failure', { ...fields, exitCode: code ?? -1 })
        waiting?.reject(Error('Antigravity exited before completion (' + code + ').'))
        resolve()
      })
    })
    const write = (obj: object) => {
      if (child.stdin.writable) child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\n')
    }
    child.stdin.on('error', () => fail('Antigravity connection lost.'))
    const output = (type: AgyEvent['type'], value: string, key?: string) => {
      if (signal.aborted) return
      bytes += value.length
      if (bytes > 4000000) throw Error('Antigravity output limit reached.')
      emit({ runtime: 'agy', id, execution, type, text: redact(value), key })
    }
    let commands: boolean | undefined
    let announceCommands: (() => void) | undefined
    const handle = (msg: any) => {
      if (!msg.method) {
        if (!waiting || msg.id !== waiting.id) return
        const w = waiting
        waiting = undefined
        if (msg.error) w.reject(Error(describeFailure(String(msg.error.message))))
        else w.resolve(msg.result)
        return
      }
      const p = msg.params
      const matches = row.native && p?.sessionId === row.native
      if (msg.id != null) {
        const cancel = () => write({ id: msg.id, result: { outcome: { outcome: 'cancelled' } } })
        if (msg.method !== 'session/request_permission')
          return write({ id: msg.id, error: { code: -32601, message: 'Unsupported client capability' } })
        const once = p?.options?.find((o: any) => o.kind === 'allow_once')
        if (!matches || loading || signal.aborted || this.reply || !once) return cancel()
        const key = randomUUID()
        this.reply = {
          key,
          answer: (yes) => {
            this.reply = undefined
            if (yes && !signal.aborted)
              write({ id: msg.id, result: { outcome: { outcome: 'selected', optionId: once.optionId } } })
            else cancel()
          },
        }
        output(
          'permission',
          String(p.toolCall?.title || 'Antigravity tool') +
            '\n' +
            JSON.stringify(p.toolCall?.rawInput ?? {}).slice(0, 4096),
          key,
        )
        return
      }
      if (!matches || msg.method !== 'session/update') return
      const u = p.update
      if (u.sessionUpdate === 'available_commands_update') {
        commands = hasSwarmCommand(u.availableCommands)
        announceCommands?.()
        return
      }
      if (loading && prompt) return
      if (
        u.sessionUpdate === 'agent_message_chunk' ||
        (loading && u.sessionUpdate === 'user_message_chunk')
      ) {
        if (u.content?.type === 'text')
          output(u.sessionUpdate === 'agent_message_chunk' ? 'assistant' : 'user', u.content.text)
      } else if (['tool_call', 'tool_call_update'].includes(u.sessionUpdate)) {
        output(
          'tool',
          String(u.title || u.kind || 'Tool').slice(0, 250) + ' · ' + (u.status || 'requested'),
          String(u.toolCallId).slice(0, 160),
        )
      }
    }
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      try {
        pending += chunk
        if (pending.length > 8388608) throw Error()
        let i
        while ((i = pending.indexOf('\n')) >= 0) {
          const line = pending.slice(0, i).trim()
          pending = pending.slice(i + 1)
          if (line) handle(JSON.parse(line))
        }
      } catch {
        fail('Antigravity sent invalid or oversized data.')
      }
    })
    const rpc = async (method: string, params: object) => {
      if (signal.aborted || ended) throw Error('Antigravity is no longer running.')
      const timer = setTimeout(
        () => fail('Antigravity timed out.'),
        method === 'session/prompt' ? 1800000 : 40000,
      )
      try {
        return await new Promise<any>((resolve, reject) => {
          waiting = { id: ++seq, resolve, reject }
          write({ id: seq, method, params })
        })
      } finally {
        clearTimeout(timer)
      }
    }
    const kill = () => {
      this.reply?.answer(false)
      if (row.native && !loading) write({ method: 'session/cancel', params: { sessionId: row.native } })
      setTimeout(() => child.kill(), 1200).unref()
    }
    signal.addEventListener('abort', kill, { once: true })
    try {
      const init = await rpc('initialize', {
        protocolVersion: 1,
        clientCapabilities: {},
        clientInfo: { name: 'ClaudeBase', version: '2.0' },
      })
      if (init?.protocolVersion !== 1) throw Error('Unsupported Antigravity protocol.')
      if (row.native && !init.agentCapabilities?.loadSession)
        throw Error('Antigravity cannot restore this session.')
      if (images.length && !init.agentCapabilities?.promptCapabilities?.image)
        throw Error('Antigravity does not support image input.')
      const config = await rpc(row.native ? 'session/load' : 'session/new', {
        cwd,
        mcpServers: [],
        ...(row.native ? { sessionId: row.native } : {}),
      })
      if (!validId(config?.sessionId) || (row.native && row.native !== config.sessionId))
        throw Error('Unexpected Antigravity session identity.')
      row.native = config.sessionId
      let choices = agyConfiguration(config.configOptions)
      const setOption = async (configId: string, value: string) => {
        const result = await rpc('session/set_config_option', { sessionId: row.native, configId, value })
        return agyConfiguration(result?.configOptions)
      }
      const nativeMode = permission === 'auto' ? 'auto' : 'default'
      const available = choices.permission?.options.some((o) => o.value === nativeMode)
      const checkMode = !!prompt || !!request.permissionMode
      let reportedMode = choices.permission?.currentValue ?? config.modes?.currentModeId
      if (prompt && !row.permissionMode && reportedMode !== 'default')
        throw Error('Antigravity requires Default mode. Choose a permission mode before sending.')
      if (checkMode && permission === 'auto' && !available)
        throw Error(
          'Antigravity Auto mode requires an OS terminal sandbox and native rollout. Select another permission mode.',
        )
      if (checkMode && reportedMode !== nativeMode) {
        if (!choices.permission || !available)
          throw Error('Antigravity did not offer its Default mode. Check native settings.')
        choices = await setOption(choices.permission.id, nativeMode)
        reportedMode = choices.permission?.currentValue
        if (reportedMode !== nativeMode) throw Error('Antigravity did not confirm the permission mode.')
      }
      if ((prompt || configure) && model && choices.model?.options.some((o) => o.value === model)) {
        if (model !== choices.model.currentValue) choices = await setOption(choices.model.id, model)
        if (choices.model?.currentValue !== model)
          throw Error('Antigravity did not confirm the selected model.')
      } else if ((prompt || configure) && model && model !== config.models?.currentModelId) {
        if (!config.models?.availableModels?.some((m: any) => m.modelId === model))
          throw Error('Model unavailable for this Antigravity session.')
        await rpc('session/set_model', { sessionId: row.native, modelId: model })
        // The legacy method returns no model-specific options.
        choices = { permission: choices.permission }
      }
      // Keep a newly allocated native identity even if configuration is rejected.
      save()
      const effectiveModel =
        prompt || configure
          ? model || choices.model?.currentValue || config.models?.currentModelId
          : choices.model?.currentValue || loadedModel(model, config.models)
      if (prompt || configure) {
        const saved = effectiveModel
          ? (row.efforts?.[effectiveModel] ?? (row.model === effectiveModel ? row.effort : undefined))
          : undefined
        const preferred =
          effort || (choices.effort?.options.some((o) => o.value === saved) ? saved : undefined)
        if (preferred) {
          if (!choices.effort?.options.some((o) => o.value === preferred))
            throw Error(
              'Antigravity does not offer that effort for the selected model. Recheck Effort before sending.',
            )
          if (preferred !== choices.effort.currentValue)
            choices = await setOption(choices.effort.id, preferred)
          if (choices.effort?.currentValue !== preferred)
            throw Error('Antigravity did not confirm the selected effort.')
          trace('session', 'effort-applied', { ...fields, method: 'agyRun' })
        }
        row.effort = choices.effort?.currentValue
        if (effectiveModel && row.effort) row.efforts = { ...row.efforts, [effectiveModel]: row.effort }
      }
      if (checkMode && (choices.permission?.currentValue ?? reportedMode) !== nativeMode)
        throw Error('Antigravity changed the permission mode while applying settings.')
      if (request.permissionMode) row.permissionMode = request.permissionMode
      row.model = effectiveModel
      save()
      if ((configure || swarm) && commands === undefined) {
        await new Promise<void>((resolve) => {
          const timeout = setTimeout(resolve, 900)
          announceCommands = () => {
            clearTimeout(timeout)
            resolve()
          }
          void closed.then(announceCommands)
        })
        announceCommands = undefined
      }
      emit({
        runtime: 'agy',
        id,
        execution,
        type: 'configuration',
        text: '',
        configuration: { ...choices, swarm: commands },
      })
      if (swarm && commands !== true)
        throw Error('This Antigravity runtime did not advertise /swarm. Check availability in Native CLI.')
      output('model', row.model || 'Antigravity default')
      trace('session', 'init', fields)
      if (!prompt) return
      loading = false
      output('ready', 'Running')
      const pictureBlocks = images.map((i) => ({ type: 'image', mimeType: i.media_type, data: i.data }))
      const textBlock = { type: 'text', text: swarm ? swarmPrompt(prompt) : prompt }
      const result = await rpc('session/prompt', {
        sessionId: row.native,
        prompt: swarm ? [textBlock, ...pictureBlocks] : [...pictureBlocks, textBlock],
      })
      if (result?.stopReason !== 'end_turn' && !signal.aborted)
        throw Error('Antigravity stopped without completing the turn.')
    } finally {
      this.reply = undefined
      child.stdin.end()
      const timer = setTimeout(() => child.kill(), 1500)
      await closed
      clearTimeout(timer)
    }
  }
  get cancelled() {
    return this.abort.signal.aborted
  }
}
