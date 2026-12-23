import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'
import { join, basename, isAbsolute } from 'node:path'
import { realpathSync, statSync } from 'node:fs'
import { redact } from './redact'
import { trace } from './telemetry'

export type AgyRow = {
  link?: string
  id: string
  cwd: string
  native?: string
  model?: string
  effort?: string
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
}
type AgyOption = { value: string; name: string }
type AgySelect = { id: string; currentValue: string; options: AgyOption[] }
export type AgyConfiguration = { model?: AgySelect; effort?: AgySelect }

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
  return { model: read('model'), effort: read('thought_level') }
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
  throw Error('AGY unavailable. Choose agy.exe under Settings → AGY.')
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
        ? 'AGY model discovery failed. Check native login or connectivity.'
        : 'AGY version check failed.',
    )
  }
}
export function describeFailure(message: string) {
  if (/login|sign.?in|unauth|credential|authenticat|401/i.test(message))
    return 'AGY authentication required. Run agy login separately.'
  if (/quota|429|resource.exhausted/i.test(message)) return 'AGY quota exhausted or rate limited.'
  if (/not found|unknown session/i.test(message))
    return 'AGY conversation unavailable. Check account and workspace.'
  return 'AGY request failed. Check native login, permissions and connection.'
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
    if (!this.reply || key !== this.reply.key) throw Error('Expired AGY approval.')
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
    const { id, execution, cwd, prompt, model, effort, configure } = request
    const fields = { runtime: 'agy' as const, sessionId: id, taskId: execution, correlationId: execution }
    const signal = this.abort.signal
    const child = spawn(supervisor, [String(process.pid), path, 'acp', '--stdio'], {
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
      child.once('error', () => fail('Could not launch AGY.'))
      child.once('close', (code) => {
        ended = true
        trace('cli', code === 0 || signal.aborted ? 'exit' : 'failure', { ...fields, exitCode: code ?? -1 })
        waiting?.reject(Error('AGY exited before completion (' + code + ').'))
        resolve()
      })
    })
    const write = (obj: object) => {
      if (child.stdin.writable) child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\n')
    }
    child.stdin.on('error', () => fail('AGY connection lost.'))
    const output = (type: AgyEvent['type'], value: string, key?: string) => {
      if (signal.aborted) return
      bytes += value.length
      if (bytes > 4000000) throw Error('AGY output limit reached.')
      emit({ runtime: 'agy', id, execution, type, text: redact(value), key })
    }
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
          String(p.toolCall?.title || 'AGY tool') +
            '\n' +
            JSON.stringify(p.toolCall?.rawInput ?? {}).slice(0, 4096),
          key,
        )
        return
      }
      if (!matches || msg.method !== 'session/update' || (loading && prompt)) return
      const u = p.update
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
        fail('AGY sent invalid or oversized data.')
      }
    })
    const rpc = async (method: string, params: object) => {
      if (signal.aborted || ended) throw Error('AGY is no longer running.')
      const timer = setTimeout(() => fail('AGY timed out.'), method === 'session/prompt' ? 1800000 : 40000)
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
      if (init?.protocolVersion !== 1) throw Error('Unsupported AGY protocol.')
      if (row.native && !init.agentCapabilities?.loadSession) throw Error('AGY cannot restore this session.')
      if (images.length && !init.agentCapabilities?.promptCapabilities?.image)
        throw Error('AGY does not support image input.')
      const config = await rpc(row.native ? 'session/load' : 'session/new', {
        cwd,
        mcpServers: [],
        ...(row.native ? { sessionId: row.native } : {}),
      })
      if (!validId(config?.sessionId) || (row.native && row.native !== config.sessionId))
        throw Error('Unexpected AGY session identity.')
      row.native = config.sessionId
      let choices = agyConfiguration(config.configOptions)
      const setOption = async (configId: string, value: string) => {
        const result = await rpc('session/set_config_option', { sessionId: row.native, configId, value })
        return agyConfiguration(result?.configOptions)
      }
      if (prompt && config.modes?.currentModeId !== 'default')
        throw Error('AGY requires Default mode. Check native settings.')
      if ((prompt || configure) && model && choices.model?.options.some((o) => o.value === model)) {
        if (model !== choices.model.currentValue) choices = await setOption(choices.model.id, model)
        if (choices.model?.currentValue !== model) throw Error('AGY did not confirm the selected model.')
      } else if ((prompt || configure) && model && model !== config.models?.currentModelId) {
        if (!config.models?.availableModels?.some((m: any) => m.modelId === model))
          throw Error('Model unavailable for this AGY session.')
        await rpc('session/set_model', { sessionId: row.native, modelId: model })
        // The legacy method returns no model-specific options.
        choices = {}
      }
      emit({ runtime: 'agy', id, execution, type: 'configuration', text: '', configuration: choices })
      row.model =
        prompt || configure
          ? model || choices.model?.currentValue || config.models?.currentModelId
          : choices.model?.options.some((o) => o.value === model)
            ? model
            : loadedModel(model, config.models) || choices.model?.currentValue
      save()
      if ((prompt || configure) && effort) {
        if (!choices.effort?.options.some((level) => level.value === effort))
          throw Error('AGY does not offer that effort for the selected model. Recheck Effort before sending.')
        if (effort !== choices.effort.currentValue) choices = await setOption(choices.effort.id, effort)
        if (choices.effort?.currentValue !== effort) throw Error('AGY did not confirm the selected effort.')
        emit({ runtime: 'agy', id, execution, type: 'configuration', text: '', configuration: choices })
        trace('session', 'effort-applied', { ...fields, method: 'agyRun' })
      }
      if (prompt || configure) row.effort = effort
      else if (row.model !== choices.model?.currentValue) {
        emit({
          runtime: 'agy',
          id,
          execution,
          type: 'configuration',
          text: '',
          configuration: { model: choices.model },
        })
      }
      output('model', row.model || 'AGY default')
      trace('session', 'init', fields)
      if (!prompt) return
      loading = false
      output('ready', 'Running')
      const result = await rpc('session/prompt', {
        sessionId: row.native,
        prompt: [
          ...images.map((i) => ({ type: 'image', mimeType: i.media_type, data: i.data })),
          { type: 'text', text: prompt },
        ],
      })
      if (result?.stopReason !== 'end_turn' && !signal.aborted)
        throw Error('AGY stopped without completing the turn.')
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
