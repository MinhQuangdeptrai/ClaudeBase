import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Pin,
  Plus,
  X,
  ChevronRight,
  Folder,
  Search,
  MessageSquare,
  Archive,
  Trash2,
  Ellipsis,
  Tag,
} from 'lucide-react'
import { basename, age, active, type Chat } from './state'
import type { Session } from './shared'
export type Tab = { id: string; cwd: string; title: string; saved: boolean; manager?: boolean }
export type Item = Session & { cwd: string }
type Meta = { pinned?: boolean; archived?: boolean; tag?: string; state?: string; time?: number }
export const meta: Record<string, Meta> = JSON.parse(localStorage.getItem('session.meta') || '{}')
export function editMeta(id: string, values: Meta) {
  meta[id] = { ...meta[id], ...values }
  localStorage.setItem('session.meta', JSON.stringify(meta))
}
export function audit(id: string, action: string) {
  if (
    action === 'queued' ||
    action === 'dispatched' ||
    action === 'queue cancelled' ||
    action === 'drop queue'
  )
    void window.base
      .telemetry(action === 'queued' || action === 'dispatched' ? action : 'dropped', id)
      .catch(() => {})
  const log = JSON.parse(localStorage.getItem('manager.audit') || '[]')
  localStorage.setItem(
    'manager.audit',
    JSON.stringify([{ id, action, time: Date.now() }, ...log.slice(0, 149)]),
  )
}
export function stateOf(id: string, c?: Chat) {
  if (c?.approvals.length || c?.waiting) return 'waiting'
  if (c && active(c) && c.lastEvent && Date.now() - c.lastEvent > 180000) return 'possibly stalled'
  return c && c.status !== 'idle' ? c.status : meta[id]?.state || 'idle'
}
interface Props {
  roots: string[]
  cwd: string
  cache: Map<string, Chat>
  current?: Chat
  go: (t: Tab | Item) => void
  create: (cwd: string) => void
  rev: number
  low: boolean
}
export function Projects({
  limit,
  roots,
  cwd,
  cache,
  current,
  go,
  create,
  rev,
  low,
  items,
  remove,
  more,
  loading,
  paint,
}: Props & {
  limit: number
  items: Session[]
  remove: (id: string) => void
  more?: () => void
  loading: boolean
  paint: () => void
}) {
  const [folded, fold] = useState(''),
    [counts, count] = useState<Record<string, number>>({}),
    [archive, show] = useState(false),
    [menu, choose] = useState('')
  useEffect(() => {
    let live = true
    const timer = setTimeout(
      async () => {
        for (const path of roots) {
          if (!live) return
          if (document.hidden) return
          if (path !== cwd)
            try {
              const n = (await window.base.sessions(path, '')).length
              if (live) count((c) => ({ ...c, [path]: n }))
            } catch {}
        }
      },
      low ? 6000 : 1800,
    )
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [roots, cwd, rev, low])
  const managerId = localStorage.getItem('manager.id')
  const rows = items
    .filter((s) => !!meta[s.id]?.archived === archive && s.id !== managerId)
    .sort((a, b) => Number(!!meta[b.id]?.pinned) - Number(!!meta[a.id]?.pinned))
  return (
    <nav className="roots projectList">
      {roots.map((path) => {
        const here = path === cwd,
          expanded = here && folded !== cwd
        const running = [...cache.values()].filter((x) => x.cwd === path && active(x))
        return (
          <div key={path}>
            <div className="folderLine">
              <button
                title={path}
                aria-expanded={expanded}
                className={'row ' + (here ? 'selected' : '')}
                onClick={() => {
                  fold(expanded ? cwd : '')
                  if (!here) go({ cwd: path, id: '', title: '', saved: false })
                }}
              >
                <ChevronRight />
                <Folder />
                <span className="truncate">{basename(path)}</span>
                {running.length > 0 && (
                  <i className={'dot ' + (running.some((c) => c.approvals.length) ? 'ask' : '')} />
                )}
                <small>{here ? items.filter((v) => v.id !== managerId).length : (counts[path] ?? '…')}</small>
              </button>
              <button
                className="icon"
                title={'New session in ' + basename(path)}
                onClick={() => {
                  fold('')
                  create(path)
                }}
              >
                <Plus />
              </button>
            </div>
            {expanded && (
              <>
                {rows.slice(0, limit).map((s) => {
                  const x = cache.get(s.id),
                    status = stateOf(s.id, x)
                  const set = (v: Meta) => {
                    editMeta(s.id, v)
                    paint()
                    choose('')
                  }
                  return (
                    <div key={s.id}>
                      <div className="folderLine leaf">
                        <button
                          className={'row session ' + (s.id === current?.id ? 'selected' : '')}
                          title={s.title + ' · ' + status}
                          onClick={() => go({ ...s, cwd })}
                          onContextMenu={(e) => {
                            e.preventDefault()
                            choose(s.id)
                          }}
                        >
                          {x && active(x) ? (
                            <i className={'dot ' + (x.approvals.length ? 'ask' : '')} />
                          ) : meta[s.id]?.pinned ? (
                            <Pin />
                          ) : (
                            <MessageSquare />
                          )}
                          <span className="truncate">{s.title}</span>
                          <small>
                            {status === 'waiting' ? 'Ask' : status === 'failed' ? 'Error' : age(s.time)}
                          </small>
                        </button>
                        <button
                          className="icon"
                          title="Session actions"
                          onClick={() => choose(menu === s.id ? '' : s.id)}
                        >
                          <Ellipsis />
                        </button>
                      </div>
                      {menu === s.id && (
                        <div className="sessionMenu">
                          <button onClick={() => set({ pinned: !meta[s.id]?.pinned })}>
                            <Pin />
                            {meta[s.id]?.pinned ? 'Unpin' : 'Pin'}
                          </button>
                          <button onClick={() => set({ archived: !archive })}>
                            <Archive />
                            {archive ? 'Restore' : 'Archive'}
                          </button>
                          <label>
                            <Tag />
                            <input
                              placeholder="Tags · Enter to save"
                              maxLength={80}
                              defaultValue={meta[s.id]?.tag}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') set({ tag: e.currentTarget.value })
                              }}
                            />
                          </label>
                          {(!x || x.saved) && (
                            <button
                              className="deleteSession"
                              disabled={!!x && active(x)}
                              onClick={() => {
                                choose('')
                                remove(s.id)
                              }}
                            >
                              <Trash2 />
                              Delete session
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
                {!rows.length && !loading && (
                  <small>{archive ? 'No archived sessions' : 'No sessions here'}</small>
                )}
                {more && <button onClick={more}>Show more</button>}
                <button className="archive" onClick={() => show(!archive)}>
                  <Archive />
                  {archive ? 'Back to recent' : 'Archived'}
                </button>
              </>
            )}
          </div>
        )
      })}
    </nav>
  )
}
export function Tabs({
  context,
  tabs,
  change,
  go,
  close,
  create,
  current,
  cache,
  paint,
}: {
  context: (t: Tab, x: number, y: number) => void
  tabs: Tab[]
  change: (tabs: Tab[]) => void
  go: Props['go']
  close: (t: Tab) => void
  create: () => void
  current: Chat
  cache: Map<string, Chat>
  paint: () => void
}) {
  const ref = useRef<HTMLDivElement>(null),
    [max, size] = useState(5),
    [menu, show] = useState(false)
  useLayoutEffect(() => {
    const ob = new ResizeObserver(([e]) => size(Math.max(1, Math.floor((e.contentRect.width - 85) / 140))))
    ob.observe(ref.current!)
    return () => ob.disconnect()
  }, [])
  useEffect(() => show(false), [current])
  const sorted = tabs.slice().sort((a, b) => Number(!!meta[b.id]?.pinned) - Number(!!meta[a.id]?.pinned))
  const visible = sorted.slice(0, max)
  if (!visible.some((t) => t.id === current.id) && visible.length) visible[visible.length - 1] = current
  const hidden = sorted.filter((t) => !visible.some((v) => v.id === t.id))
  const draw = (t: Tab) => {
    const x = cache.get(t.id),
      title = t.manager ? 'Manager Clawd' : x?.title || t.title
    return (
      <div
        key={t.id}
        data-runtime={x?.runtime || 'claude'}
        className={'sessionTab ' + (t.id === current.id ? 'selected' : '')}
        onContextMenu={(e) => {
          e.preventDefault()
          show(false)
          context(t, e.clientX, e.clientY)
        }}
        draggable
        onDragStart={(e) => e.dataTransfer.setData('application/x-session', t.id)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          const i = tabs.findIndex((v) => v.id === e.dataTransfer.getData('application/x-session'))
          if (i < 0) return
          const list = tabs.slice()
          list.splice(
            tabs.findIndex((v) => v.id === t.id),
            0,
            ...list.splice(i, 1),
          )
          change(list)
        }}
        onAuxClick={(e) => {
          if (e.button === 1) close(t)
        }}
      >
        <button
          className="truncate"
          title={basename(t.cwd) + ' · ' + title}
          onClick={() => {
            show(false)
            go(t)
          }}
        >
          {x && active(x) && <i className={'dot ' + (x.approvals.length ? 'ask' : '')} />}
          {title}
        </button>
        <button
          className="icon"
          title="Pin session"
          aria-pressed={!!meta[t.id]?.pinned}
          onClick={() => {
            editMeta(t.id, { pinned: !meta[t.id]?.pinned })
            paint()
          }}
        >
          <Pin />
        </button>
        <button className="icon" title="Close session tab" onClick={() => close(t)}>
          <X />
        </button>
      </div>
    )
  }
  return (
    <div className="sessionTabs" ref={ref}>
      {visible.map(draw)}
      <button className="icon" title="New session tab" onClick={create}>
        <Plus />
      </button>
      {!!hidden.length && <button onClick={() => show(!menu)}>+{hidden.length}</button>}
      {menu && !!hidden.length && <div className="tabMenu">{hidden.map(draw)}</div>}
    </div>
  )
}
export function Manager({
  cache,
  roots,
  rev,
  go,
  create,
  low,
  attach,
  dispatch,
  native,
  paint,
}: Props & {
  native: string[]
  attach: (s: string) => void
  dispatch: (item: Item, text: string) => void
  paint: () => void
}) {
  const [query, type] = useState(''),
    [folder, filter] = useState(''),
    [date, from] = useState(''),
    [state, status] = useState('')
  const [rows, set] = useState<Item[]>([]),
    [busy, wait] = useState(false),
    [errors, fail] = useState(0),
    [selected, inspect] = useState(''),
    [text, write] = useState(''),
    [limit, more] = useState(60)
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    let live = true
    const paths = folder ? [folder] : roots
    wait(true)
    fail(0)
    more(60)
    const timer = setTimeout(
      async () => {
        const result: Item[] = []
        for (const cwd of paths) {
          if (!live) return
          try {
            const q = query.trim().toLowerCase()
            const tags = (id: string) => meta[id]?.tag?.toLowerCase().includes(q)
            const all = !q || basename(cwd).toLowerCase().includes(q)
            const items = await window.base.sessions(cwd, all ? '' : q)
            if (!all && Object.keys(meta).some(tags)) {
              const ids = new Set(items.map((s) => s.id))
              items.push(...(await window.base.sessions(cwd, '')).filter((s) => !ids.has(s.id) && tags(s.id)))
            }
            for (const s of items) result.push({ ...s, cwd })
          } catch {
            if (live) fail((n) => n + 1)
          }
        }
        if (live) {
          set(result.sort((a, b) => b.time - a.time))
          wait(false)
        }
      },
      query ? (low ? 650 : 300) : 40,
    )
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query, folder, roots, rev, low])
  const list = rows.slice()
  for (const x of cache.values())
    if (
      (x.saved || x.entries.length || active(x)) &&
      roots.includes(x.cwd) &&
      (!folder || folder === x.cwd) &&
      !list.some((r) => r.id === x.id) &&
      x.title.toLowerCase().includes(query.toLowerCase())
    )
      list.unshift({ id: x.id, cwd: x.cwd, title: x.title, time: x.lastEvent || Date.now() })
  const get = (s: Item) => (native.includes(s.id) ? 'native' : stateOf(s.id, cache.get(s.id)))
  const managerId = localStorage.getItem('manager.id')
  const visible = list.filter(
    (s) =>
      s.id !== managerId &&
      !cache.get(s.id)?.side &&
      (!state || get(s) === state) &&
      (!date || s.time >= new Date(date + 'T00:00').getTime()),
  )
  return (
    <div className="manager">
      <h3>
        Manager Clawd <small>Home Chat</small>
      </h3>
      <p>
        Search locally across trusted folders. Home Chat can request a read-only search. Approving sends up to
        12 matching titles and snippets to your provider. Messages and cancellations stay under your control.
      </p>
      <div className="filters">
        <Search />
        <input
          type="search"
          placeholder="Find messages, files or tags"
          maxLength={480}
          value={query}
          onChange={(e) => type(e.target.value)}
        />
        <select value={folder} onChange={(e) => filter(e.target.value)}>
          <option value="">All projects</option>
          {roots.map((r) => (
            <option value={r} key={r}>
              {basename(r)}
            </option>
          ))}
        </select>
        <select value={state} onChange={(e) => status(e.target.value)}>
          <option value="">All states</option>
          {[
            'idle',
            'running',
            'waiting',
            'done',
            'failed',
            'stopped',
            'stopping',
            'possibly stalled',
            'native',
          ].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <input type="date" aria-label="Since" value={date} onChange={(e) => from(e.target.value)} />
        <button title="Create in selected project" disabled={!folder} onClick={() => create(folder)}>
          <Plus />
        </button>
      </div>
      <small>
        {busy ? 'Searching…' : visible.length + ' sessions'}
        {errors ? ' · ' + errors + ' folders unavailable' : ''}
      </small>
      {visible.slice(0, limit).map((s) => {
        const x = cache.get(s.id),
          live = x && active(x),
          status = get(s)
        return (
          <div className="manageRow" key={s.id}>
            <button
              className="row"
              onClick={() => {
                inspect(selected === s.id ? '' : s.id)
                write('')
              }}
            >
              <ChevronRight />
              <b className="truncate">{s.title}</b>
              <small>
                {basename(s.cwd)} · {status} · {age(s.time)}
              </small>
            </button>
            {s.snippet && (
              <button className="snippet" onClick={() => go(s)}>
                {s.snippet}
              </button>
            )}
            {selected === s.id && (
              <>
                <div className="actions15">
                  <button
                    onClick={() => {
                      audit(s.id, 'open')
                      go(s)
                    }}
                  >
                    Open session
                  </button>
                  <button
                    onClick={() => {
                      attach(
                        JSON.stringify({
                          project: basename(s.cwd),
                          title: s.title,
                          status,
                          snippet: s.snippet,
                          tag: meta[s.id]?.tag,
                        }),
                      )
                      audit(s.id, 'attach selection')
                    }}
                  >
                    Add to prompt
                  </button>
                  {live && (
                    <button
                      onClick={() => {
                        audit(s.id, 'request stop')
                        void window.base.stop(s.id)
                      }}
                    >
                      Stop turn
                    </button>
                  )}
                  {x?.queued && (
                    <button
                      onClick={() => {
                        x.queued = undefined
                        audit(s.id, 'drop queue')
                        paint()
                      }}
                    >
                      Remove queued message
                    </button>
                  )}
                </div>
                {status !== 'native' && (!x || x.saved) && !x?.queued && (
                  <div className="filters">
                    <input
                      placeholder="Message this session · Ask mode"
                      value={text}
                      maxLength={8000}
                      onChange={(e) => write(e.target.value)}
                    />
                    <button
                      disabled={!text.trim()}
                      onClick={() => {
                        dispatch(s, text)
                        write('')
                      }}
                    >
                      {live ? 'Queue on success' : 'Send message'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )
      })}
      {visible.length > limit && <button onClick={() => more(limit + 60)}>Show more</button>}
      <details>
        <summary>Management history</summary>
        {JSON.parse(localStorage.getItem('manager.audit') || '[]').map((r: any, i: number) => (
          <p key={i}>
            {new Date(r.time).toLocaleString()} · {r.action} · {r.id.slice(0, 8)}
          </p>
        ))}
      </details>
    </div>
  )
}
