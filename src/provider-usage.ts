import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { dirname } from 'node:path'
import { resolveSettings } from '@anthropic-ai/claude-agent-sdk'
import { agyEnv, locateAgy } from './agy'
import { safe } from './redact'

export type QuotaGroup = {
  name: string
  description: string
  buckets: { name: string; window: string; remaining: number; reset?: number }[]
}
export type ProviderData =
  { kind: 'vilao'; balance: number; currency: 'VND' } | { kind: 'antigravity'; groups: QuotaGroup[] }
export type ProviderSnapshot = {
  kind: 'vilao' | 'antigravity' | 'other'
  data?: ProviderData
  updated?: number
  stale: boolean
  issue?: string
}
const tracking = 'https://api.vilao.ai/v1/tracking'
const minimumDelay = 30_000
const asRecord = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : undefined)
const label = (value: unknown) =>
  typeof value === 'string'
    ? safe(value)
        .replace(/[\x00-\x1f]/g, ' ')
        .slice(0, 450)
    : ''
export function parseVilao(value: unknown): ProviderData {
  const balance = asRecord(value)?.balance
  const numeric = typeof balance === 'string' && /^-?\d+(\.\d+)?$/.test(balance) ? Number(balance) : balance
  if (typeof numeric !== 'number' || !Number.isFinite(numeric))
    throw Error('Vilao did not report a valid account balance.')
  return { kind: 'vilao', balance: numeric, currency: 'VND' }
}
export function parseAntigravity(value: unknown): ProviderData {
  const result = asRecord(value)
  const command = asRecord(result?.command)
  const groups = asRecord(command?.data)?.groups
  if (result?.status !== 'SUCCESS' || command?.name !== 'usage' || !Array.isArray(groups))
    throw Error('Antigravity did not report account quota through the CLI.')
  const data: QuotaGroup[] = []
  for (const item of groups.slice(0, 24)) {
    const row = asRecord(item)
    const name = label(row?.name)
    if (!name || !Array.isArray(row?.buckets)) continue
    const buckets: QuotaGroup['buckets'] = []
    for (const item of row.buckets.slice(0, 24)) {
      const bucket = asRecord(item)
      const remaining = bucket?.remaining_fraction
      if (typeof remaining !== 'number' || !Number.isFinite(remaining) || remaining < 0 || remaining > 1)
        continue
      const reset = typeof bucket?.reset_time === 'string' ? Date.parse(bucket.reset_time) : NaN
      buckets.push({
        name: label(bucket?.name) || 'Quota',
        window: label(bucket?.window),
        remaining,
        reset: Number.isFinite(reset) ? reset : undefined,
      })
    }
    if (buckets.length) data.push({ name, description: label(row.description), buckets })
  }
  if (!data.length) throw Error('Antigravity returned no usable quota pools.')
  return { kind: 'antigravity', groups: data }
}
async function vilao(key: string) {
  const response = await fetch(tracking, {
    headers: { Authorization: 'Bearer ' + key },
    signal: AbortSignal.timeout(5000),
    redirect: 'error',
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw Error('Could not refresh Vilao balance.')
  }
  const stream = response.body?.getReader()
  if (!stream) throw Error('Vilao returned no data.')
  let size = 0
  const chunks: Uint8Array[] = []
  try {
    for (;;) {
      const { done, value } = await stream.read()
      if (done) break
      size += value.length
      if (size > 128_000) throw Error('Vilao response exceeded the limit.')
      chunks.push(value)
    }
  } finally {
    await stream.cancel().catch(() => {})
  }
  return parseVilao(JSON.parse(Buffer.concat(chunks).toString('utf8')))
}
async function antigravity(path: string) {
  const { stdout } = await promisify(execFile)(path, ['usage', '--json'], {
    cwd: dirname(path),
    windowsHide: true,
    timeout: 9000,
    maxBuffer: 256_000,
    env: agyEnv(),
  })
  return parseAntigravity(JSON.parse(stdout))
}
type Cached = { data?: ProviderData; time?: number; next: number; failures: number; pending?: Promise<void> }
export class ProviderUsage {
  private cache = new Map<string, Cached>()
  async read(
    cwd: string,
    runtime: 'claude' | 'agy',
    override: string,
    force = false,
    minutes = 5,
  ): Promise<ProviderSnapshot> {
    if (runtime === 'agy') {
      try {
        const exe = locateAgy(override)
        return await this.load('antigravity', exe, () => antigravity(exe), minutes, force)
      } catch {
        return {
          kind: 'antigravity',
          stale: false,
          issue: 'Install or choose the Antigravity CLI to read account quota.',
        }
      }
    }
    let environment: SettingsEnv
    let userEnvironment: SettingsEnv
    try {
      const [project, user] = await Promise.all([
        resolveSettings(cwd ? { cwd } : { settingSources: ['user'] }),
        resolveSettings({ settingSources: ['user'] }),
      ])
      environment = project.effective.env || {}
      userEnvironment = user.effective.env || {}
    } catch {
      return { kind: 'other', stale: false, issue: 'Could not read the effective Claude Code provider.' }
    }
    if (vilaoOrigin(environment, process.env) !== 'https://api.vilao.ai')
      return { kind: 'other', stale: false }
    const key = vilaoAccountKey(environment, userEnvironment, process.env)
    if (!key)
      return {
        kind: 'vilao',
        stale: false,
        issue: 'The active Vilao account does not match the user-level Claude Code configuration.',
      }
    const account = createHash('sha256').update(key).digest('hex')
    return this.load('vilao', account, () => vilao(key), minutes, force)
  }
  async load(
    kind: 'vilao' | 'antigravity',
    identity: string,
    request: () => Promise<ProviderData>,
    minutes: number,
    force: boolean,
  ): Promise<ProviderSnapshot> {
    const cacheKey = kind + ':' + identity
    const state = this.cache.get(cacheKey) ?? { next: 0, failures: 0 }
    this.cache.set(cacheKey, state)
    const now = Date.now()
    const ttl = minutes * 60_000
    if (!state.pending && now >= state.next && (force || !state.time || now - state.time >= ttl)) {
      state.pending = Promise.resolve()
        .then(request)
        .then((data) => {
          state.data = data
          state.time = Date.now()
          state.failures = 0
          state.next = Date.now() + minimumDelay
        })
        .catch(() => {
          state.failures++
          state.next = Date.now() + Math.min(600_000, minimumDelay * 2 ** Math.min(5, state.failures - 1))
        })
        .finally(() => {
          state.pending = undefined
        })
    }
    if (state.pending) await state.pending
    return {
      kind,
      data: state.data,
      updated: state.time,
      stale: !!state.time && (state.failures > 0 || Date.now() - state.time >= ttl),
      issue: state.failures ? 'Refresh failed. Retry after a short delay.' : undefined,
    }
  }
}
type SettingsEnv = Record<string, string | undefined>
function vilaoOrigin(settings: SettingsEnv, env: SettingsEnv) {
  return parsedOrigin(settings.ANTHROPIC_BASE_URL ?? env.ANTHROPIC_BASE_URL)
}
function token(settings: SettingsEnv, env: SettingsEnv) {
  return (
    settings.ANTHROPIC_AUTH_TOKEN ??
    settings.ANTHROPIC_API_KEY ??
    env.ANTHROPIC_AUTH_TOKEN ??
    env.ANTHROPIC_API_KEY
  )
}
export function vilaoAccountKey(project: SettingsEnv, user: SettingsEnv, env: SettingsEnv) {
  // A workspace may change the CLI environment. Require a matching
  // user-level account before background status can transmit a bearer token.
  if (
    vilaoOrigin(project, env) !== 'https://api.vilao.ai' ||
    vilaoOrigin(user, env) !== 'https://api.vilao.ai'
  )
    return
  const key = token(user, env)
  if (key && key === token(project, env) && !/[\r\n]/.test(key)) return key
}
function parsedOrigin(value?: string) {
  try {
    const url = new URL(value || '')
    return !url.username && !url.password ? url.origin : ''
  } catch {
    return ''
  }
}
