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
  draft: string
  photos: Photo[]
  staging: number
  sent?: { photos: Photo[]; draft: string; files: string[] }
  files: string[]
  more?: boolean
  offset: number
  info?: Extract<RunEvent, { type: 'init' }>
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
      if (e.entry.kind === 'assistant' && !e.entry.parent) c.partial = ''
      c.entries.push(e.entry)
      break
    case 'delta':
      c.partial += e.text
      break
    case 'init':
      c.info = e
      break
    case 'approval':
      c.approvals.push(e.approval)
      break
    case 'resolved':
      c.approvals = c.approvals.filter((a) => a.requestId !== e.requestId)
      break
    case 'end':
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
