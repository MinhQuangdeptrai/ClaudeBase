import { isMainThread, parentPort, workerData } from 'node:worker_threads'
import { isAbsolute, relative } from 'node:path'
import {
  getSessionInfo,
  getSessionMessages,
  listSessions,
  renameSession,
} from '@anthropic-ai/claude-agent-sdk'
import { entries, display, containsText } from './entries.js'
import type { SDKSessionInfo } from '@anthropic-ai/claude-agent-sdk'
import type { Entry, History, Session } from './shared.js'
import { redact } from './redact.js'

export type HistoryRequest =
  | { action: 'sessions'; cwd: string; search: string }
  | { action: 'history'; cwd: string; id: string; offset: number }
  | { action: 'rename'; cwd: string; id: string; title: string }

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
function belongs(session: SDKSessionInfo, cwd: string) {
  // Different Windows paths can have the same sanitized transcript directory.
  return (
    uuid.test(session.sessionId) &&
    (!session.cwd ||
      (typeof session.cwd === 'string' && isAbsolute(session.cwd) && relative(cwd, session.cwd) === ''))
  )
}
async function discover(cwd: string, search: string): Promise<Session[]> {
  if (typeof search !== 'string' || search.length > 500) throw new Error('Use a shorter search.')
  const needle = search.trim().toLowerCase()
  const rows: Session[] = []
  const list = await listSessions({ dir: cwd, includeWorktrees: false, includeProgrammatic: true })
  for (const item of list) {
    if (!belongs(item, cwd)) continue
    const id = item.sessionId
    const title =
      [item.customTitle, item.summary, item.firstPrompt].find(
        (value) => typeof value === 'string' && value.trim(),
      ) || 'Untitled conversation'
    const label = display(title, 240).replace(/\s+/g, ' ').trim()
    const row = { id, title: label, time: item.lastModified }
    if (!needle || label.toLowerCase().includes(needle) || id.includes(needle)) {
      rows.push(row)
      continue
    }
    // Parse one transcript at a time. No search index or prompt cache on disk.
    const messages = await getSessionMessages(id, { dir: cwd })
    if (messages.some((msg) => msg.type !== 'system' && containsText(msg.message, needle))) rows.push(row)
  }
  return rows
}

async function page(cwd: string, id: string, offset: number): Promise<History> {
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid history offset.')
  const messages = await getSessionMessages(id, { dir: cwd, includeSystemMessages: true })
  // Zero starts at the latest turn. Later requests use the exclusive index of
  // the oldest message already shown. Appended turns leave this anchor intact.
  if (offset && offset >= messages.length) throw new Error('The session changed. Refresh its history.')
  const end = offset || messages.length
  const groups: Entry[][] = []
  let start = end,
    size = 0
  while (start > 0 && groups.length < 60 && size < 512 * 1024) {
    const row = entries(messages[--start])
    if (!row.length) continue
    groups.push(row)
    for (const item of row) size += item.text.length
  }
  return { entries: groups.reverse().flat(), more: start > 0, next: start }
}

export async function handle(request: HistoryRequest): Promise<Session[] | History | void> {
  const { cwd } = request
  if (!isAbsolute(cwd)) throw new Error('Select a workspace first.')
  if (request.action === 'sessions') return discover(cwd, request.search)
  const { id } = request
  if (typeof id !== 'string' || !uuid.test(id)) throw new Error('Invalid session ID.')
  const item = await getSessionInfo(id, { dir: cwd })
  if (!item || !belongs(item, cwd)) throw new Error('Claude Code session not found in this workspace.')
  if (request.action === 'history') return page(cwd, id, request.offset)
  if (request.action === 'rename') {
    const title = request.title
    if (typeof title !== 'string' || !title.trim() || title.length > 160 || /[\x00-\x1f]/.test(title))
      throw new Error('Use a one-line title of 1 to 160 characters.')
    if (redact(title) !== title) throw new Error('Remove credentials from the title.')
    await renameSession(id, title.trim(), { dir: cwd })
  }
}

if (!isMainThread && parentPort && workerData?.action) {
  handle(workerData).then(
    (value) => parentPort?.postMessage({ value }),
    (error) =>
      parentPort?.postMessage({
        error: redact(error instanceof Error ? error.message : 'Could not read this session.'),
      }),
  )
}
