import { appendFileSync, mkdirSync, renameSync, statSync, openSync, readSync, closeSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'

export const components = ['app', 'renderer', 'ipc', 'session', 'queue', 'cli', 'browser'] as const
type Component = (typeof components)[number]
const events =
  'start database-ready ready quit crash rejection exception error exit request response failure spawn init connected authorized disconnected approval resolved waiting done failed stopped cancel queued dropped dispatched open close navigate loaded timeout interrupted effort-applied'.split(
    ' ',
  )
const methods = [
  'link',
  'providerStatus',
  'contextPreview',
  'usage',
  'usagePrice',
  'usageExport',
  'contextSize',
  'memory',
  'vault',
  'agyInfo',
  'agyRun',
  'agyStop',
  'agyApprove',
  'stopAgent',
  ...'prefs pet copyText diagnostics fullAccess catalog listFiles watchFiles fileIds describe fileAction external previewFile panelAccess panelReady browserBounds browser terminalStart terminalInput terminalResize terminalClose image removeImage info discover project forget select settings sessions history picture rename deleteSession git diff edit config attach ping doctor maintenance desktop desktopStatus stamp run approve stop telemetry'.split(
    ' ',
  ),
]
const codes = 'ERROR ENOENT EACCES EPERM EBUSY EPIPE ECONNRESET ETIMEDOUT EINVAL ERR_INVALID_ARG_TYPE'.split(
  ' ',
)
const id = (x: unknown) =>
  typeof x === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(x) ? x : undefined
const numeric = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined)
type Fields = {
  runtime?: string
  sessionId?: string
  taskId?: string
  correlationId?: string
  durationMs?: number
  method?: string
  error?: unknown
  exitCode?: number | null
}
const limit = 1024 * 1024
// Reconstruct the record on both sides. Never serialize inputs, Error.message, paths or arbitrary keys.
function clean(v: any) {
  if (
    !v ||
    !components.includes(v.component) ||
    !events.includes(v.event) ||
    typeof v.timestamp !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v.timestamp)
  )
    return
  return {
    timestamp: v.timestamp as string,
    severity: v.severity === 'error' ? 'error' : 'info',
    provider:
      v.runtime === 'agy' || v.provider === 'agy'
        ? 'agy'
        : v.component === 'cli' ||
            v.component === 'session' ||
            v.runtime === 'claude-code' ||
            v.provider === 'claude-code'
          ? 'claude-code'
          : 'claudebase',
    component: v.component as Component,
    event: v.event as string,
    sessionId: id(v.sessionId),
    taskId: id(v.taskId),
    correlationId: id(v.correlationId),
    method: methods.includes(v.method) ? (v.method as string) : undefined,
    durationMs: numeric(v.durationMs),
    exitCode: numeric(v.exitCode),
    errorCode: codes.includes(v.errorCode) ? (v.errorCode as string) : undefined,
    stack: Array.isArray(v.stack)
      ? v.stack.filter((x: unknown) => typeof x === 'string' && /^\d{1,7}:\d{1,7}$/.test(x)).slice(0, 6)
      : undefined,
  }
}
export function journal(dir: string) {
  const file = join(dir, 'events.jsonl')
  let size = 0,
    timer: NodeJS.Timeout | undefined
  const pending: string[] = []
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    size = statSync(file).size
    // Keep a torn final record separate from the first event of the next launch.
    if (size > 0 && size < limit) {
      const fd = openSync(file, 'r')
      try {
        const last = Buffer.alloc(1)
        if (readSync(fd, last, 0, 1, size - 1) && last[0] !== 10) pending.push('\n')
      } finally {
        closeSync(fd)
      }
    }
  } catch {}
  function flush() {
    clearTimeout(timer)
    timer = undefined
    if (!pending.length) return
    const batch = pending.splice(0).join('')
    try {
      if (size + batch.length > limit) {
        renameSync(file, file + '.1')
        size = 0
      }
      appendFileSync(file, batch, { mode: 0o600 })
      size += batch.length
    } catch {
      /* Disk failure must not take down chat. */
    }
  }
  function write(component: Component, event: string, fields: Fields = {}) {
    try {
      const failed = ['crash', 'exception', 'rejection', 'error', 'failure', 'failed', 'timeout'].includes(
        event,
      )
      const e = fields.error as NodeJS.ErrnoException | undefined
      const row = clean({
        ...fields,
        timestamp: new Date().toISOString(),
        component,
        event,
        correlationId: fields.correlationId ?? randomUUID(),
        severity: failed ? 'error' : 'info',
        errorCode: failed && codes.includes(e?.code ?? '') ? e?.code : failed ? 'ERROR' : undefined,
        stack:
          typeof e?.stack === 'string'
            ? e.stack
                .split('\n')
                .slice(1, 8)
                .map((l) => l.match(/:(\d+:\d+)\)?$/)?.[1])
            : undefined,
      })
      if (!row) return
      pending.push(JSON.stringify(row) + '\n')
      if (failed || pending.length >= 64 || event === 'quit') flush()
      else timer ??= setTimeout(flush, 200).unref()
    } catch {}
  }
  return { write, flush }
}
let active: ReturnType<typeof journal> | undefined
export function startLog(dir: string) {
  active = journal(dir)
  return active
}
export function trace(...args: Parameters<ReturnType<typeof journal>['write']>) {
  active?.write(...args)
}
export async function records(dir: string) {
  const rows = []
  for (const f of ['events.jsonl.1', 'events.jsonl']) {
    try {
      const path = join(dir, f)
      if ((await stat(path)).size > limit) continue
      for (const line of (await readFile(path, 'utf8')).split('\n')) {
        try {
          const row = clean(JSON.parse(line))
          if (row) rows.push(row)
        } catch {}
      }
    } catch {}
  }
  return rows.reverse()
}
