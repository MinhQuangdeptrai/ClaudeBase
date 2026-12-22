import type { Photo } from './attachments'
import type { Entry, RunEvent, Approval, Usage, Session } from './shared'
export type Chat = {
  effort?: import('./shared').Effort
  ultracode?: boolean
  cwd: string
  id: string
  title: string
  saved: boolean
  loading?: boolean
  entries: Entry[]
  approvals: Approval[]
  status: 'idle' | 'running' | 'stopping' | 'done' | 'failed' | 'stopped'
  partial: string
  streamChanged?: () => void
  draft: string
  photos: Photo[]
  staging: number
  sent?: { photos: Photo[]; draft: string; files: string[] }
  files: string[]
  more?: boolean
  offset: number
  info?: Extract<RunEvent, { type: 'init' }>
  turn?: { started: number; tool?: { at: number; name: string; file: string } }
  usage?: Usage
}
export function chat(cwd: string, s?: Session): Chat {
  return {
    cwd,
    id: s?.id || crypto.randomUUID(),
    title: s?.title || 'New session',
    saved: !!s,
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
export function receive(c: Chat, e: RunEvent) {
  if (e.id !== c.id) return
  switch (e.type) {
    case 'entry':
      if (c.turn && e.entry.kind === 'tool' && e.entry.tool) {
        let file = ''
        try {
          const input = JSON.parse(e.entry.text)
          const path = input.file_path || input.notebook_path
          if (typeof path === 'string') file = basename(path)
        } catch {
          /* A truncated tool block has no usable filename. */
        }
        c.turn.tool = { at: Date.now(), name: e.entry.tool, file }
      }
      if (e.entry.kind === 'assistant' && !e.entry.parent) c.partial = ''
      c.entries.push(e.entry)
      break
    case 'delta':
      c.partial += e.text
      break
    case 'init':
      c.saved = true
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
      c.turn = undefined
      if (c.partial) c.entries.push({ kind: 'assistant', text: c.partial })
      c.partial = ''
      c.approvals = []
      c.status = e.status
      c.usage = e.usage
      if (e.error) c.entries.push({ kind: 'error', text: e.error })
      if (e.status === 'stopped')
        c.entries.push({
          kind: 'notice',
          text: 'Turn interrupted. Check any partial edits before continuing.',
        })
  }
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
