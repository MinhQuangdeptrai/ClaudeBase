import type { Photo } from './attachments'
import type { Entry, RunEvent, Approval, Usage, Session } from './shared'
export type Chat = {
  contextOptions?: import('./continuity').ContextOptions
  runtime?: 'agy' | 'claude'
  agyId?: string
  agyModel?: string
  agyEffort?: string
  agyConfig?: import('./agy').AgyConfiguration
  agyMode?: import('./agy').AgyPermissionMode
  swarmArmed?: boolean
  swarmRequest?: import('./swarm').SwarmRequestState
  swarmBoardRequest?: number
  acp?: string
  agyPermission?: import('./agy').AgyEvent
  transition?: string
  waitForSwitch?: boolean
  pendingRuntime?: 'agy' | 'claude'
  claudeNative?: boolean
  contextSize?: number
  sharing?: boolean
  model?: string
  mode?: import('./shared').Run['mode']
  secondary?: Chat
  includeContext?: boolean
  side?: boolean
  manager?: boolean
  queued?: string
  queue?: string[]
  stamp?: number
  panelsOff?: boolean
  panel?: string
  wide?: boolean
  scroll?: number
  lastEvent?: number
  nativeView?: boolean
  nativeCommand?: string
  nativeEnding?: boolean
  nativeRefresh?: Promise<void>
  plain?: string[]
  timing?: { start: number; first?: number; delta?: number; end?: number }
  effort?: import('./shared').Effort
  ultracode?: boolean
  thinking?: 'adaptive' | 'disabled'
  cwd: string
  id: string
  title: string
  saved: boolean
  loading?: boolean
  entries: Entry[]
  approvals: Approval[]
  status: 'idle' | 'running' | 'stopping' | 'done' | 'failed' | 'stopped'
  partial: string
  waiting?: boolean
  draft: string
  photos: Photo[]
  staging: number
  quote?: { text: string; message: string }
  sent?: DraftSubmission
  issues?: Partial<Record<'composer' | 'attachment' | 'owner' | 'control' | 'approval' | 'swarm', string>>
  nativeInput?: boolean
  files: string[]
  more?: boolean
  offset: number
  info?: Extract<RunEvent, { type: 'init' }>
  turn?: { started: number; tool?: { id?: string; at: number; name: string; file: string } }
  windowUsage?: Usage
  compact?: Usage['compact']
  usage?: Usage
  total?: Usage
  review?: import('./shared').Git
  agents?: import('./shared').AgentInfo[]
  beat?: { name: string; failed?: boolean }
  confirmedUltra?: boolean
}
export type DraftSubmission = Pick<Chat, 'draft' | 'photos' | 'files' | 'quote' | 'contextOptions'> & {
  entry: Entry
}
export function takeSubmission(c: Chat, entry: Entry): DraftSubmission {
  const sent = {
    entry,
    draft: c.draft,
    photos: c.photos,
    files: c.files,
    quote: c.quote,
    contextOptions: c.contextOptions,
  }
  c.sent = sent
  c.draft = ''
  c.photos = []
  c.files = []
  c.quote = undefined
  c.contextOptions = undefined
  return sent
}
export function settleSubmission(c: Chat, status: 'done' | 'failed' | 'stopped') {
  const sent = c.sent
  c.sent = undefined
  if (!sent || status === 'done') return sent

  // Keep text typed during the turn and any newer attachments alongside the recovered submission.
  const quote =
    c.quote && sent.quote && c.quote.message !== sent.quote.message
      ? sent.quote.text
          .split('\n')
          .map((line) => '> ' + line)
          .join('\n')
      : ''
  c.draft = [quote, sent.draft, c.draft].filter(Boolean).join('\n\n')
  c.quote ??= sent.quote
  c.contextOptions ??= sent.contextOptions
  c.files = [...new Set([...sent.files, ...c.files])]
  c.photos = [...sent.photos, ...c.photos.filter((p) => !sent.photos.some((old) => old.id === p.id))]
  sent.entry.pictures = undefined
  sent.entry.failed = status === 'failed'
  return sent
}

export const runtimeName = (runtime: Chat['runtime']) => (runtime === 'agy' ? 'Antigravity' : 'Claude Code')
export function waitingForApproval(c: Chat) {
  return c.approvals.length > 0 || !!c.agyPermission
}
export function chatOwnerState(c: Chat) {
  if (c.status === 'stopping') return 'Stopping'
  if (waitingForApproval(c)) return 'Permission required'
  return c.turn ? 'Running' : 'Starting request'
}

export function chat(cwd: string, s?: Session): Chat {
  return {
    cwd,
    id: s?.id || crypto.randomUUID(),
    title: s?.title || 'New session',
    saved: !!s,
    stamp: s?.time,
    entries: [],
    approvals: [],
    status: 'idle',
    draft: '',
    photos: [],
    staging: 0,
    files: [],
    partial: '',
    offset: 0,
  }
}
export const active = (c: Chat) => c.status === 'running' || c.status === 'stopping'
// A rejected run IPC has no end event. A queued follow-up belongs only to
// that attempt and must never be picked up on a later successful turn.
export function failStart(c: Chat, audit: (id: string, action: string) => void) {
  c.status = 'failed'
  if (!c.queued) return false
  c.queued = undefined
  audit(c.id, 'queue cancelled')
  return true
}
export function receive(c: Chat, e: RunEvent) {
  if (e.id !== c.id) return
  c.lastEvent = Date.now()
  if (c.timing) {
    const elapsed = Math.round(performance.now() - c.timing.start)
    if (e.type !== 'review') c.timing.first ??= elapsed
    if (e.type === 'delta') c.timing.delta ??= elapsed
    if (e.type === 'end') c.timing.end = elapsed
  }
  switch (e.type) {
    case 'agent':
      c.agents = [...(c.agents || []).filter((a) => a.id !== e.agent.id), e.agent].sort((a, b) => a.at - b.at)
      break
    case 'review':
      c.review = e.value
      break
    case 'waiting':
      c.waiting = e.value
      break
    case 'permission':
      if (c.info) c.info.permission = e.value
      break
    case 'entry':
      if (c.turn && e.entry.kind === 'result' && c.turn.tool && c.turn.tool.id === e.entry.toolId) {
        c.beat = { name: c.turn.tool.name, failed: e.entry.failed }
        c.turn.tool = undefined
      }
      if (c.turn && e.entry.kind === 'tool' && e.entry.tool) {
        let file = ''
        try {
          const input = JSON.parse(e.entry.text)
          const path = input.file_path || input.notebook_path
          if (typeof path === 'string') file = basename(path)
        } catch {
          /* A truncated tool block has no usable filename. */
        }
        c.turn.tool = { id: e.entry.toolId, at: Date.now(), name: e.entry.tool, file }
      }
      if (e.entry.kind === 'assistant' && !e.entry.parent) c.partial = ''
      if (e.entry.kind === 'assistant' && !e.entry.parent && active(c)) e.entry.buffered = true
      c.entries.push(e.entry)
      break
    case 'delta':
      c.partial += e.text
      break
    case 'init':
      c.saved = true
      c.confirmedUltra = e.ultra
      c.turn ??= { started: Date.now() }
      c.info = e
      break
    case 'approval':
      c.approvals.push(e.approval)
      break
    case 'resolved':
      c.approvals = c.approvals.filter((a) => a.requestId !== e.requestId)
      break
    case 'end':
      if (c.agents)
        c.agents = c.agents.map((a) =>
          ['running', 'pending', 'paused'].includes(a.status) ? { ...a, status: 'No longer reporting' } : a,
        )
      for (const row of c.entries) if (row.buffered) delete row.buffered
      c.waiting = false
      c.turn = undefined
      c.beat = undefined
      if (c.partial) c.entries.push({ kind: 'assistant', text: c.partial, ultra: c.confirmedUltra })
      c.partial = ''
      c.approvals = []
      const input = c.entries.findLast((row) => row.kind === 'user' && !row.parent)
      if (input) input.end = { status: e.status, duration: e.usage?.duration }
      c.status = e.status
      c.usage = e.usage
      c.windowUsage = e.usage?.context != null ? e.usage : undefined
      if (e.usage?.compact) c.compact = e.usage.compact
      if (e.usage) c.total = addUsage(c.total, e.usage)
      if (e.error) c.entries.push({ kind: 'error', text: e.error })
      if (e.status === 'stopped')
        c.entries.push({
          kind: 'notice',
          text: 'Turn interrupted. Check any partial edits before continuing.',
        })
  }
}
export function addUsage(prev: Usage | undefined, next: Usage) {
  const result = { ...prev }
  for (const key of ['input', 'output', 'cacheRead', 'cacheWrite', 'cost'] as const) {
    const value = next[key]
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0)
      result[key] = key === 'cost' ? value : (prev?.[key] ?? 0) + value
  }
  return result
}
export const basename = (s: string) => s.split(/[\\/]/).filter(Boolean).pop() || s
export function age(time: number) {
  const mins = (Date.now() - time) / 60000
  return mins < 1
    ? 'now'
    : mins < 60
      ? Math.floor(mins) + 'm'
      : mins < 1440
        ? Math.floor(mins / 60) + 'h'
        : Math.floor(mins / 1440) + 'd'
}
