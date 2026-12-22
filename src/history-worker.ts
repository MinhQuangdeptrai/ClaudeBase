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
import { addUsage } from './state.js'
import type { Usage } from './shared.js'

export type HistoryRequest =
  | { action: 'sessions'; cwd: string; search: string }
  | { action: 'history'; cwd: string; id: string; offset: number }
  | { action: 'picture'; cwd: string; id: string; message: string; index: number }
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
// Volatile, per-session document index. Never serialize prompts or attachment data.
const index = new Map<string, { stamp: number; rows: { uuid: string; text: string }[]; size: number }>()
let units = 0
async function lookup(cwd: string, id: string, stamp: number, needle: string) {
  const key = cwd + '\0' + id
  let doc = index.get(key)
  if (!doc || doc.stamp !== stamp) {
    if (doc) {
      units -= doc.size
      index.delete(key)
    }
    const messages = await getSessionMessages(id, { dir: cwd })
    const rows = messages.flatMap((m) =>
      m.type === 'system'
        ? []
        : entries(m).map((e) => ({ uuid: m.uuid, text: redact(e.text).replace(/\s+/g, ' ') })),
    )
    doc = { stamp, rows, size: rows.reduce((n, row) => n + row.text.length + 100, 0) }
    if (doc.size <= 8000000) {
      while (index.size && (units + doc.size > 12000000 || index.size >= 2000)) {
        const oldest = index.keys().next().value!
        units -= index.get(oldest)!.size
        index.delete(oldest)
      }
      units += doc.size
      index.set(key, doc)
    }
  }
  for (const r of doc.rows) {
    const pos = r.text.toLowerCase().indexOf(needle)
    if (pos >= 0)
      return { hit: r.uuid, snippet: r.text.slice(Math.max(0, pos - 44), pos + needle.length + 65) }
  }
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
    const match = await lookup(cwd, id, item.lastModified, needle).catch(() => undefined)
    if (match) rows.push({ ...row, ...match })
  }
  return rows
}

type Transcript = Awaited<ReturnType<typeof getSessionMessages>>
let cached: { key: string; messages: Transcript } | undefined
async function transcript(cwd: string, id: string, modified: number) {
  const key = JSON.stringify([cwd, id, modified])
  if (!isMainThread && cached?.key === key) return cached.messages
  const messages = await getSessionMessages(id, { dir: cwd, includeSystemMessages: true })
  if (!isMainThread) cached = { key, messages }
  return messages
}
function totals(messages: Transcript) {
  const seen = new Set<string>()
  let usage: Usage | undefined
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.type !== 'assistant') continue
    const body = m.message as { id?: string; usage?: Record<string, number> }
    const k = body?.id || m.uuid,
      u = body?.usage
    if (!u || seen.has(k)) continue
    seen.add(k)
    usage = addUsage(usage, {
      input: u.input_tokens,
      output: u.output_tokens,
      cacheRead: u.cache_read_input_tokens,
      cacheWrite: u.cache_creation_input_tokens,
    })
  }
  return usage
}
async function page(messages: Transcript, offset: number): Promise<History> {
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid history offset.')
  // Zero starts at the latest turn. Later requests use the exclusive index of
  // the oldest message already shown. Appended turns leave this anchor intact.
  if (offset && offset >= messages.length) throw new Error('The session changed. Refresh its history.')
  const end = offset || messages.length
  const groups: Entry[][] = []
  let start = end,
    size = 0
  while (start > 0 && groups.length < 60 && size < 512 * 1024) {
    const m = messages[--start]
    const body = m.message as { id?: string; content?: { type: string }[] }
    const row = entries(m)
    for (const e of row) if (e.kind === 'user') e.archived = true
    if (m.type === 'assistant' && typeof body?.id === 'string') for (const e of row) e.messageId = body.id
    if (m.type === 'user' && Array.isArray(body?.content)) {
      const pictures = body.content.flatMap((b, index) =>
        b?.type === 'image' ? [{ message: m.uuid, index }] : [],
      )
      if (pictures.length) {
        for (let i = row.length - 1; i >= 0; i--)
          if (row[i].kind === 'user' && row[i].text === '[Attached image]') row.splice(i, 1)
        const entry = row.find((e) => e.kind === 'user')
        if (entry) entry.pictures = pictures
        else row.unshift({ kind: 'user', text: '', pictures })
      }
    }
    if (!row.length) continue
    for (const e of row) e.uuid = m.uuid
    groups.push(row)
    for (const item of row) size += item.text.length + (item.patch?.length ?? 0)
  }
  return {
    entries: groups.reverse().flat(),
    more: start > 0,
    next: start,
    total: offset ? undefined : totals(messages),
  }
}

export async function handle(request: HistoryRequest): Promise<Session[] | History | string | void> {
  const { cwd } = request
  if (!isAbsolute(cwd)) throw new Error('Select a workspace first.')
  if (request.action === 'sessions') return discover(cwd, request.search)
  const { id } = request
  if (typeof id !== 'string' || !uuid.test(id)) throw new Error('Invalid session ID.')
  const item = await getSessionInfo(id, { dir: cwd })
  if (!item || !belongs(item, cwd)) throw new Error('Claude Code session not found in this workspace.')
  if (request.action === 'history') return page(await transcript(cwd, id, item.lastModified), request.offset)
  if (request.action === 'picture') {
    const m = (await transcript(cwd, id, item.lastModified)).find(
      (m) => m.uuid === request.message && m.type === 'user',
    )
    const body = m?.message as {
      content?: { type: string; source?: { type: string; media_type: string; data: string } }[]
    }
    const b = body?.content?.[request.index],
      src = b?.source
    if (
      b?.type !== 'image' ||
      src?.type !== 'base64' ||
      !/^image\/(png|jpeg|webp|gif)$/.test(src.media_type) ||
      typeof src.data !== 'string' ||
      src.data.length > 12 * 1024 * 1024 ||
      !/^[a-zA-Z0-9+/=]+$/.test(src.data)
    )
      throw Error('Preview unavailable in the native transcript.')
    return 'data:' + src.media_type + ';base64,' + src.data
  }
  if (request.action === 'rename') {
    const title = request.title
    if (typeof title !== 'string' || !title.trim() || title.length > 160 || /[\x00-\x1f]/.test(title))
      throw new Error('Use a one-line title of 1 to 160 characters.')
    if (redact(title) !== title) throw new Error('Remove credentials from the title.')
    await renameSession(id, title.trim(), { dir: cwd })
  }
}

if (!isMainThread && parentPort && workerData?.reader) {
  const port = parentPort
  let chain = Promise.resolve()
  port.on('message', ({ id, request }) => {
    chain = chain.then(async () => {
      try {
        port.postMessage({ id, value: await handle(request) })
      } catch {
        port.postMessage({ id, error: 'Could not load this native session item.' })
      }
    })
  })
} else if (!isMainThread && parentPort && workerData?.action) {
  handle(workerData).then(
    (value) => parentPort?.postMessage({ value }),
    (error) =>
      parentPort?.postMessage({
        error: redact(error instanceof Error ? error.message : 'Could not read this session.'),
      }),
  )
}
