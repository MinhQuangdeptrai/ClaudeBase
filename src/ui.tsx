import { ReplySelection } from './ReplySelection'
import { useEffect, useLayoutEffect, useState, useReducer, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { stage, discard, releasePictures, type Photo } from './attachments'
import {
  ImagePlus,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Globe,
  History,
  Layers,
  LoaderCircle,
  MessageSquare,
  Minus,
  PanelLeft,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Slash,
  Square,
  SquarePen,
  SquareTerminal,
  Terminal,
  Trash2,
  X,
  BookOpen,
  Map as MapIcon,
  ScanSearch,
  Gauge,
  Zap,
} from 'lucide-react'
import { chat, receive, active, age, basename, type Chat } from './state'
import { FileMenu } from './Links'
import { Context } from './Context'
import { Settings } from './Settings'
import { Review, Stats } from './Review'
import { Messages, Approve, CopyText } from './messages'
import type { Prefs, Theme } from './api'
import { useWorkspaceGit } from './liveGit'
import type { Run, Session } from './shared'
import './style.css'
import './photos.css'
import './panels.css'
import './compact.css'
import { Progress, Tokens } from './Processing'
import { Panel, PanelButtons, usePanels } from './Panel'
import { Models, shortModel as abbreviate, Efforts, CommandList } from './Controls'
import { Clawd, Motion } from './Clawd'
import type { Catalog } from './catalog'

const api = window.base
const emptyRoots: string[] = []
const cache = new Map<string, Chat>()
const open = new Map<string, Chat>()
const modeNames = {
  manual: 'Ask before edits',
  plan: 'Plan mode',
  acceptEdits: 'Accept edits',
  dontAsk: 'Deny prompts',
  bypassPermissions: 'Full access',
  auto: 'Auto',
}
const suggestions = [
  [
    BookOpen,
    'Explain project',
    'Walk me through the architecture of this project and the most important files.',
  ],
  [ScanSearch, 'Review changes', 'Review my current Git changes for bugs and regressions.'],
  [MapIcon, 'Plan a feature', 'Help me plan the implementation of '],
] as const
function clean(err: unknown) {
  return String(err).replace(/^Error: (?:Error invoking remote method '[^']+': Error: )?/, '')
}
function Hero() {
  return (
    <div className="hero">
      <div className="dots" />
      <span>+</span>
      <span>+</span>
      <span>+</span>
      <span>+</span>
      <i className="mark" />
    </div>
  )
}
function Stream({ chat, follow }: { chat: Chat; follow: { current: boolean } }) {
  const el = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    let frame = 0
    const write = () => {
      frame = 0
      if (!el.current) return
      el.current.textContent = chat.partial
      const view = el.current.closest('.messages')
      if (view && follow.current) view.scrollTop = view.scrollHeight
    }
    write()
    chat.streamChanged = () => {
      if (!frame) frame = requestAnimationFrame(write)
    }
    return () => {
      chat.streamChanged = undefined
      cancelAnimationFrame(frame)
    }
  }, [chat, follow])
  return <div className="partial" ref={el} />
}
function App() {
  const [p, setP] = useState<Prefs>()
  const [info, setInfo] = useState<Awaited<ReturnType<typeof api.info>>>()
  const [recent, setRecent] = useState<string[]>([])
  const [list, setList] = useState<Session[]>([])
  const [q, query] = useState('')
  const [limit, setLimit] = useState(60)
  const [searching, setSearching] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const [preview, previewImage] = useState<Photo>()
  const [zoom] = useState(() => (url: string, name: string) => {
    previewImage({ id: '', name, url })
    setView('Image preview')
  })
  const [drag, setDrag] = useState(false)
  const [view, setView] = useState('')
  useEffect(() => {
    if (view !== 'Image preview') previewImage(undefined)
  }, [view])
  const [err, error] = useState('')
  const [consoles, setConsoles] = useState<string[]>([])
  const [sidebar, side] = useState(true)
  const [animate, setAnimate] = useState(() => localStorage.getItem('clawd.still') !== 'true')
  const [visible, setVisible] = useState(!document.hidden)
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    let shown = true
    const update = () => setVisible(shown && !media.matches && !document.hidden)
    const off = api.onVisible((value) => {
      shown = value
      update()
    })
    update()
    media.addEventListener('change', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      off()
      media.removeEventListener('change', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  const [showClawd, setShowClawd] = useState(() => localStorage.getItem('clawd.hidden') !== 'true')
  const [clawdAvailable, setClawdAvailable] = useState<boolean>()
  const [data, setData] = useState<Catalog>({ model: '', models: [], commands: [] })
  const [checking, setChecking] = useState(false)

  const [mode, setMode] = useState<Run['mode']>('manual')
  const [highlight, highlightRow] = useState(0)
  const [dismissed, dismiss] = useState(false)
  const [rev, refresh] = useReducer((x) => x + 1, 0)
  const [, paint] = useReducer((x) => x + 1, 0)

  const area = useRef<HTMLTextAreaElement>(null),
    scroll = useRef<HTMLDivElement>(null),
    follow = useRef(true)
  const cwd = p?.cwd || ''
  const c = open.get(cwd)
  const [computer, setComputer] = useState(() => localStorage.getItem('deskdive.panel') === 'true')
  const panels = usePanels(cwd, p?.roots || emptyRoots)
  const git = useWorkspaceGit(
    cwd,
    rev,
    panels.visibleTabs.some((t) => t.kind === 'Files'),
  )
  const [external, setExternal] = useState(() => localStorage.getItem('links.external') === 'true')
  const web = (url: string) => (external ? void api.external(url) : panels.open('Browser', url))
  const [visited, visit] = useState<{ url: string; name: string }>()
  useEffect(() => {
    visit(undefined)
    return api.onBrowser((s) => {
      if (!s.url || s.loading || s.error || !s.status || s.status >= 400) return
      const u = new URL(s.url)
      if (
        !u.search &&
        !u.hash &&
        c?.entries.some((e) => e.text.includes(u.href) || (e.text.includes(u.origin) && u.pathname === '/'))
      )
        visit({ url: u.href, name: s.title || u.host })
    })
  }, [c])
  const availableModel = p?.model || data.model || c?.info?.model || 'CLI default'
  const capabilities = data.models.find((m) => m.id === availableModel)
  const selectedEffort =
    !capabilities?.locked && c?.effort && capabilities?.effort?.includes(c.effort) ? c.effort : undefined
  const typed = c?.draft || ''
  const suggestionsForSlash =
    !view && !dismissed && /^\/[\w:-]*$/.test(typed)
      ? data.commands.filter((s) => s.name.toLowerCase().startsWith(typed.slice(1).toLowerCase())).slice(0, 5)
      : []
  function insertCommand(name: string, isTerminal: boolean) {
    setView('')
    dismiss(true)
    if (isTerminal) {
      if (c && /^\/[\w:-]*$/.test(c.draft)) c.draft = ''
      panels.open('Claude', name)
    } else draft('/' + name + (name === 'effort' ? ' status' : ' '))
  }
  const checkEffort = view === 'Effort'
  const floating = checkEffort || view === 'Model' || view === 'Permissions' || view === 'Context'
  const effective = c && active(c) ? c.info?.permission : undefined
  const label = effective === 'default' ? 'manual' : effective || mode
  const shortModel =
    capabilities?.name && capabilities.name !== availableModel && capabilities.name.length < 32
      ? capabilities.name
      : abbreviate(availableModel)
  const pop = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const node = pop.current
    if (!node || !['Model', 'Effort'].includes(view)) return
    const trigger = node.parentElement!.querySelector<HTMLElement>(
      view === 'Model' ? 'button[title="Model"]' : 'button[title="Effort and Ultracode"]',
    )!
    const update = () => {
      if (!node.parentElement || !trigger) return
      const dock = node.parentElement!.getBoundingClientRect(),
        r = trigger.getBoundingClientRect()
      node.style.right = Math.max(0, Math.min(dock.width - node.offsetWidth, dock.right - r.right)) + 'px'
      node.style.bottom = dock.bottom - r.top + 6 + 'px'
      node.style.maxHeight = Math.max(120, r.top - 60) + 'px'
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node.parentElement!)
    observer.observe(trigger)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [view, availableModel, c?.effort, c?.ultracode])
  useEffect(() => {
    if (!floating) return
    function dismissPanel(e: Event) {
      if (e.target instanceof Element && e.target.closest('.pickerMenu,[data-trigger]')) return
      setView('')
    }
    document.addEventListener('pointerdown', dismissPanel, true)
    window.addEventListener('blur', dismissPanel)
    return () => {
      document.removeEventListener('pointerdown', dismissPanel, true)
      window.removeEventListener('blur', dismissPanel)
    }
  }, [floating])
  useEffect(() => {
    if (!p) return
    let valid = true
    api
      .catalog(cwd, checkEffort)
      .then((v) => {
        if (valid) setData(v)
      })
      .catch((e) => {
        if (valid) error(clean(e))
      })
      .finally(() => {
        if (valid) setChecking(false)
      })
    return () => {
      valid = false
    }
  }, [cwd, !!p, rev, c?.info, view === 'Commands' || view === 'Model' || view === 'Effort', checkEffort])
  const running = [...cache.values()].filter(active)
  const busy = running.find((x) => x.cwd === cwd)
  const current = useRef(cwd)
  current.current = cwd
  function select(x: Chat) {
    setMode('manual')
    dismiss(false)
    highlightRow(0)
    void api.fullAccess(x.cwd, x.id, false)
    cache.set(x.id, x)
    open.set(x.cwd, x)
    follow.current = true
    setView('')
    paint()
    void api.select(x.cwd, x.saved || x.entries.length ? x.id : '')
    for (const [key, t] of cache)
      if (
        cache.size > 10 &&
        !active(t) &&
        !t.draft &&
        !t.files.length &&
        !t.quote &&
        !t.photos.length &&
        !t.staging &&
        open.get(t.cwd) !== t
      ) {
        releasePictures(t.entries)
        cache.delete(key)
      }
    setTimeout(() => area.current?.focus(), 30)
  }
  function start() {
    if (cwd) {
      select(chat(cwd))
      query('')
    } else void project()
  }
  async function read(x: Chat, more = false) {
    if (x.loading) return
    x.loading = true
    paint()
    try {
      const h = await api.history(x.cwd, x.id, more ? x.offset : 0)
      const el = scroll.current,
        prev = el?.scrollHeight || 0
      if (!more) {
        releasePictures(x.entries)
        x.total = h.total
      }
      if (!more)
        x.confirmedUltra = h.entries.findLast((row) => row.kind === 'assistant' && !row.parent)?.ultra
      x.entries = more ? [...h.entries, ...x.entries] : h.entries
      x.more = h.more
      x.offset = h.next
      if (more && el)
        requestAnimationFrame(() => {
          if (scroll.current === el) el.scrollTop += el.scrollHeight - prev
        })
    } catch (e) {
      error(clean(e))
      cache.delete(x.id)
      if (open.get(x.cwd) === x) select(chat(x.cwd))
    } finally {
      x.loading = false
      paint()
    }
  }
  function switchTo(s: Session, path = cwd) {
    const old = cache.get(s.id)
    if (old && old.cwd === path) {
      select(old)
      return
    }
    const x = chat(path, s)
    select(x)
    void read(x)
  }
  function load(prefs: Prefs) {
    const path = prefs.cwd
    setP(prefs)
    setView('')
    query('')
    setList([])

    setMode('manual')
    if (!path) {
      void api.discover().then(setRecent)
      return
    }
    const id = prefs.selected[path]
    if (!open.has(path)) {
      if (id) switchTo({ id, title: 'Session', time: 0 }, path)
      else select(chat(path))
    }
    if (prefs.interrupted[path] && !running.some((x) => x.cwd === path))
      error('Previous shutdown interrupted a turn. Check the native history and changes.')
    refresh()
  }
  async function project(path?: string) {
    const next = await api.project(path)
    load(next)
  }
  function update(x: Chat = elected()) {
    paint()
    if (!active(x)) requestAnimationFrame(() => area.current?.focus())
  }
  function elected() {
    return open.get(current.current)!
  }
  function draft(v: string) {
    if (c) {
      c.draft = v
      setView('')
      update(c)
    }
  }
  async function add(files: File[]) {
    if (!c || !files.length || active(c)) return
    c.staging++
    paint()
    try {
      for (const file of files) {
        try {
          const photo = await stage(c.id, file)
          if (cache.has(c.id)) c.photos.push(photo)
          else discard(c.id, photo)
        } catch (e) {
          error(clean(e))
        }
      }
    } finally {
      c.staging--
      update(c)
    }
  }
  function removePhoto(x: Chat, f: Photo) {
    x.photos = x.photos.filter((i) => i.id !== f.id)
    discard(x.id, f)
    setView('')
    previewImage(undefined)
    paint()
  }
  async function send() {
    const x = c
    if (
      !x ||
      busy ||
      consoles.includes(cwd) ||
      x.staging ||
      x.loading ||
      (!x.draft.trim() && (!x.photos.length || x.quote))
    )
      return
    const quote = x.quote
    const prompt = [
      ...(quote
        ? [
            quote.text
              .split('\n')
              .map((line) => '> ' + line)
              .join('\n'),
            '',
          ]
        : []),
      x.draft.trim(),
      ...x.files.map((f) => '@' + JSON.stringify(f.replaceAll('\\', '/'))),
    ].join('\n')
    const before = x.draft,
      files = x.files,
      photos = x.photos
    if (photos.length) x.sent = { photos, draft: before, files, quote }
    x.quote = undefined
    x.photos = []
    if (!x.entries.length && !x.saved) x.title = prompt.split('\n')[0].slice(0, 90) || 'Image attachment'
    x.status = 'running'
    visit(undefined)
    x.review = undefined
    x.info = undefined
    x.usage = undefined
    x.draft = ''
    x.files = []
    x.entries.push({
      kind: 'user',
      text: prompt,
      at: Date.now(),
      pictures: photos.map(({ name, thumb, url }) => ({ name, thumb, url })),
    })
    follow.current = true
    query('')
    setView('')
    paint()
    try {
      await api.run({
        cwd,
        id: x.id,
        resume: x.saved,
        prompt,
        imageIds: photos.map((f) => f.id),
        model: p!.model,
        effort: selectedEffort,
        thinking: capabilities?.adaptive ? x.thinking : undefined,
        ultracode: x.ultracode,
        mode,
      })
    } catch (e) {
      x.entries.pop()
      x.sent = undefined
      x.photos = photos
      x.draft = before
      x.files = files
      x.quote = quote
      x.status = 'failed'
      error(clean(e))
      paint()
    }
  }
  function stop() {
    if (c && active(c)) {
      c.status = 'stopping'
      paint()
      void api.stop(c.id)
    }
  }
  async function settings(theme: Theme, model: string) {
    await api.settings(theme, model)
    setP({ ...p!, theme, model })
    setView('')
  }
  useEffect(() => {
    const oops = (e: PromiseRejectionEvent) => {
      e.preventDefault()
      error(clean(e.reason))
    }
    window.addEventListener('unhandledrejection', oops)
    void api.prefs().then(load)
    void api.info().then(setInfo)
    const off = api.onEvent((e) => {
      const x = cache.get(e.id)
      if (!x) return
      const firstDelta = e.type === 'delta' && !x.partial
      receive(x, e)
      if (e.type === 'delta') {
        if (firstDelta) paint()
        x.streamChanged?.()
        return
      }
      if (e.type === 'entry' && e.entry.kind === 'assistant' && !e.entry.parent) x.streamChanged?.()
      if (e.type === 'end') {
        if (x.sent) {
          if (e.status === 'done') x.sent.photos.forEach((f) => void api.removeImage(x.id, f.id))
          else {
            const input = x.entries.findLast((row) => row.kind === 'user')
            if (input) {
              input.pictures = undefined
              input.failed = true
            }
            x.photos = x.sent.photos
            if (!x.draft) {
              x.draft = x.sent.draft
              x.files = x.sent.files
              x.quote ??= x.sent.quote
            }
            if (e.status === 'failed')
              x.entries.push({
                kind: 'notice',
                text: 'Images kept for retry. Verify that the selected model and gateway accept image input, or remove the images.',
              })
          }
          x.sent = undefined
        }
        refresh()
        if (x === elected()) requestAnimationFrame(() => area.current?.focus())
      }
      paint()
    })
    return () => {
      off()
      window.removeEventListener('unhandledrejection', oops)
    }
  }, [])
  useEffect(() => {
    if (!cwd) return
    let valid = true
    setSearching(true)
    setLimit(60)
    const t = setTimeout(
      () =>
        api
          .sessions(cwd, q)
          .then((rows) => {
            if (!valid) return
            for (const s of rows) {
              const x = cache.get(s.id)
              if (x) {
                x.saved = true
                x.title = s.title
              }
            }
            setList(rows)
          })
          .catch((e) => {
            if (valid) error(clean(e))
          })
          .finally(() => {
            if (valid) setSearching(false)
          }),
      q ? 300 : 0,
    )
    return () => {
      valid = false
      clearTimeout(t)
    }
  }, [cwd, q, rev])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target as HTMLElement)?.closest?.('.toolbody')) return
      if (e.key === 'Escape' && panels.menu) {
        panels.setMenu(false)
        return
      }
      if (e.key === 'Escape') {
        if (view) setView('')
        else if (q) query('')
        else if (c && active(c)) stop()
        else panels.choose('')
      }
      if (view) return
      if (e.ctrlKey && e.code === 'Backquote' && cwd) {
        e.preventDefault()
        panels.active?.kind === 'Terminal' ? panels.choose('') : panels.open('Terminal')
      }
      if (e.ctrlKey && e.key === 'n') start()
      if (e.ctrlKey && e.key === ',') setView('Settings')
      if (e.ctrlKey && e.key === 'k') {
        side(true)
        setTimeout(() => document.querySelector<HTMLInputElement>('#search')?.focus(), 60)
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  useLayoutEffect(() => {
    if (scroll.current && follow.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [c, c?.entries.length, c?.status, c?.approvals.length, c?.review])
  useLayoutEffect(() => {
    if (area.current) {
      area.current.style.height = 'auto'
      area.current.style.height = Math.min(136, area.current.scrollHeight) + 'px'
    }
  }, [c, typed, c?.status, panels.active, panels.width, sidebar])
  if (!p) return null
  const fresh = c && !c.entries.length && !c.loading && !active(c)

  const items = list.slice(0, limit)
  if (!q)
    for (const x of cache.values())
      if (
        x.cwd === cwd &&
        !items.some((s) => s.id === x.id) &&
        (!x.saved || active(x)) &&
        (x.entries.length || active(x) || x.draft || x.photos.length || x.files.length || x.quote)
      )
        items.unshift({ id: x.id, title: x.entries.length ? x.title : 'Unsent draft', time: Date.now() })
  const sessionName = c?.title || 'New session'
  const toggle = (v: string) => {
    if (v === 'Effort') setChecking(!data.initialized)
    setView(view === v ? '' : v)
  }
  const terminal = async () => {
    if (consoles.includes(cwd)) return
    setView('')
    setConsoles((l) => [...l, cwd])
    try {
      await api.console(cwd, c?.saved ? c.id : '')
      if (c?.saved && !active(c)) void read(c)
    } finally {
      setConsoles((l) => l.filter((k) => k !== cwd))
      refresh()
    }
  }
  const projects = (
    <>
      <button className="row" onClick={() => project()}>
        <FolderPlus />
        Open folder
        <Plus />
      </button>
      {p.roots.map((path) => (
        <div key={path} className="pair">
          <button title={path} className="row" onClick={() => project(path)}>
            <Folder />
            <span className="truncate">{basename(path)}</span>
            {path === cwd && <Check />}
          </button>
          <button
            title="Forget folder without deleting files"
            className="icon"
            onClick={async () => {
              const next = await api.forget(path)
              open.delete(path)
              for (const [k, x] of cache)
                if (x.cwd === path) {
                  x.photos.forEach((f) => discard(x.id, f))
                  releasePictures(x.entries)
                  cache.delete(k)
                }
              load(next)
            }}
          >
            <Minus />
          </button>
        </div>
      ))}
    </>
  )
  const composer = c && (
    <>
      <div className="compose">
        {showClawd && <Clawd key={c.id} chat={c} onAvailable={setClawdAvailable} />}
        <input
          ref={picker}
          hidden
          type="file"
          aria-label="Select images"
          accept="image/png,image/jpeg,image/gif,image/webp"
          multiple
          onChange={(e) => {
            void add(Array.from(e.target.files || []))
            e.target.value = ''
          }}
        />
        {c.quote && (
          <div className="quoted" data-source={c.quote.message}>
            <span>{c.quote.text}</span>
            <button
              className="icon"
              title="Remove quote"
              onClick={() => {
                c.quote = undefined
                paint()
                area.current?.focus()
              }}
            >
              <X />
            </button>
          </div>
        )}
        {(c.photos.length > 0 || c.staging > 0) && (
          <div className="photos">
            {c.photos.map((f) => (
              <div key={f.id}>
                <button
                  className="thumb"
                  title={'Preview ' + f.name}
                  onClick={() => {
                    previewImage(f)
                    setView('Image preview')
                  }}
                >
                  <img src={f.thumb || f.url} alt={f.name} />
                </button>
                <button className="remove" title="Remove image" onClick={() => removePhoto(c, f)}>
                  <X />
                </button>
              </div>
            ))}
            {c.staging > 0 && <LoaderCircle className="spin" />}
          </div>
        )}
        {c.files.length > 0 && (
          <div className="files">
            {c.files.map((f) => (
              <button
                key={f}
                title={f}
                onClick={() => {
                  c.files = c.files.filter((x) => x !== f)
                  paint()
                }}
              >
                <FileCode2 />
                {basename(f)}
                <X />
              </button>
            ))}
          </div>
        )}
        {suggestionsForSlash.length > 0 && (
          <div className="slashPopup">
            {suggestionsForSlash.map((s, i) => (
              <button
                key={s.name}
                className={'row ' + (i === highlight ? 'selected' : '')}
                onClick={() => insertCommand(s.name, s.terminal)}
              >
                <b className="truncate">/{s.name}</b>
                <small className="truncate">{s.description}</small>
                {s.terminal && <Terminal />}
              </button>
            ))}
          </div>
        )}
        <textarea
          ref={area}
          autoFocus
          aria-label="Prompt"
          rows={1}
          value={c.draft}
          placeholder={fresh ? 'Ask Claude to build, fix, or explore…' : 'Message Claude Code…'}
          onChange={(e) => {
            c.draft = e.target.value
            dismiss(false)
            highlightRow(0)
            paint()
          }}
          onKeyDown={(e) => {
            if (suggestionsForSlash.length && !e.nativeEvent.isComposing && !e.shiftKey) {
              if (e.key === 'Escape') {
                e.preventDefault()
                dismiss(true)
                return
              }
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                const n = suggestionsForSlash.length
                highlightRow((highlight + (e.key === 'ArrowDown' ? 1 : -1) + n) % n)
                return
              }
              const item = suggestionsForSlash[highlight] || suggestionsForSlash[0]
              if (e.key === 'Tab' || (e.key === 'Enter' && (item.terminal || typed !== '/' + item.name))) {
                e.preventDefault()
                insertCommand(item.name, item.terminal)
                return
              }
            }
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void send()
            }
          }}
        />
        <footer>
          <button
            title="Attach images (paste or drop)"
            disabled={active(c)}
            className="icon"
            onClick={() => picker.current?.click()}
          >
            <ImagePlus />
          </button>
          <button
            title="Reference project files"
            className="icon"
            onClick={async () => {
              c.files = [...new Set([...c.files, ...(await api.attach(cwd))])]
              update(c)
            }}
          >
            <Paperclip />
          </button>
          <button className="icon" title="Commands and skills" onClick={() => toggle('Commands')}>
            <Slash />
          </button>
          <span className="spacer" />
          <button
            data-trigger
            aria-expanded={view === 'Model'}
            title="Model"
            aria-label={'Model · ' + availableModel}
            onClick={() => toggle('Model')}
          >
            <Layers />
            <span className="truncate" title={availableModel}>
              {shortModel}
            </span>
            <ChevronDown />
          </button>
          <button
            data-trigger
            title="Effort and Ultracode"
            aria-expanded={checkEffort}
            className={c.ultracode ? 'ultra' : ''}
            onClick={() => toggle('Effort')}
          >
            {c.ultracode ? <Zap /> : <Gauge />}
            {selectedEffort || 'Effort'}
            {c.ultracode ? ' · Ultra' : ''}
            <ChevronDown />
          </button>
          {active(c) ? (
            <button className="send" title="Stop turn (Esc)" onClick={stop}>
              <Square fill="currentColor" />
            </button>
          ) : (
            <button
              className="send"
              title="Send (Enter)"
              disabled={
                !!busy ||
                consoles.includes(cwd) ||
                !!c.staging ||
                (!c.draft.trim() && (!c.photos.length || !!c.quote)) ||
                c.loading ||
                !!info?.error
              }
              onClick={send}
            >
              <ArrowUp />
            </button>
          )}
        </footer>
      </div>
      <div className="composerMeta">
        <button
          className={label === 'bypassPermissions' ? 'dangerMode' : ''}
          data-trigger
          title="Permission mode"
          aria-expanded={view === 'Permissions'}
          disabled={active(c)}
          onClick={() => toggle('Permissions')}
        >
          <ShieldCheck />
          {modeNames[label as Run['mode']] || label}
          <ChevronDown />
        </button>

        <div className="spacer" />
        {git?.branch && (
          <button
            onClick={() => {
              panels.open('Review')
              refresh()
            }}
          >
            <GitBranch />
            {git.branch} <Stats items={git.changes} />
          </button>
        )}
      </div>
      {floating && view !== 'Context' && (
        <section
          ref={pop}
          className={
            'pickerMenu ' +
            (checkEffort ? 'effortMenu' : view === 'Model' ? 'modelMenu' : 'permissionMenu') +
            (c.ultracode ? ' enabled' : '')
          }
          role="group"
          aria-label={view}
        >
          {view === 'Model' && <Models data={data} model={p.model} pick={(id) => settings(p.theme, id)} />}
          {view === 'Permissions' && (
            <>
              <p>Applies to your next turn. Existing rules and hooks still apply.</p>
              {Object.entries(modeNames).map(([k, v], i) => (
                <button
                  key={k}
                  className="option"
                  onClick={async () => {
                    const enabled = c && (await api.fullAccess(cwd, c.id, k === 'bypassPermissions'))
                    setMode(k === 'bypassPermissions' && !enabled ? 'manual' : (k as Run['mode']))
                    setView('')
                  }}
                >
                  <b>
                    {v}
                    {mode === k && <Check />}
                  </b>
                  <small>
                    {
                      [
                        'Use Claude Code’s standard permission prompts.',
                        'Explore and plan before making changes.',
                        'Let Claude Code approve supported file edits automatically.',
                        'Automatically decline operations that would require approval.',
                        'Skip normal permission prompts. Confirmation required.',
                        'Claude Code classifies tool requests. May incur additional usage.',
                      ][i]
                    }
                  </small>
                </button>
              ))}
            </>
          )}
          {view === 'Effort' && c && (
            <Efforts
              adaptive={capabilities?.adaptive}
              thinking={c.thinking}
              think={(v) => {
                c.thinking = v
                paint()
              }}
              checking={checking}
              levels={capabilities?.effort}
              locked={capabilities?.locked}
              effort={selectedEffort}
              ultra={c.ultracode}
              apply={(effort, ultra) => {
                c.effort = effort
                c.ultracode = ultra
                paint()
              }}
            />
          )}
        </section>
      )}
    </>
  )
  return (
    <Motion.Provider value={animate && visible && view !== 'Settings' && !(panels.wide && panels.active)}>
      <div
        className={'app ' + p.theme}
        onPaste={(e) => {
          if (!c || view || !e.clipboardData.files.length) return
          e.preventDefault()
          if (active(c)) {
            error('Wait for the turn to finish before attaching images.')
            return
          }
          void add(Array.from(e.clipboardData.files))
        }}
        onDragOver={(e) => {
          e.preventDefault()
          if (c && !view && !active(c) && e.dataTransfer.types.includes('Files')) setDrag(true)
        }}
        onDragLeave={(e) => {
          if (!e.relatedTarget) setDrag(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          if (c && !view && !active(c)) void add(Array.from(e.dataTransfer.files))
          else error('Open an idle conversation to add images.')
        }}
      >
        {cwd && (
          <FileMenu
            key={cwd}
            cwd={cwd}
            report={error}
            web={web}
            open={(command) => panels.open('Files', command)}
            zoom={zoom}
          />
        )}
        {drag && <div className="drop">Drop images to attach</div>}
        {sidebar && (
          <aside inert={view === 'Settings'}>
            <header>
              <i className="mark" />
              ClaudeBase
              <button className="icon" title="Hide sidebar" onClick={() => side(false)}>
                <PanelLeft />
              </button>
            </header>
            <button className="new" onClick={start}>
              <SquarePen />
              {cwd ? 'New session' : 'Open project'}
              <kbd>Ctrl N</kbd>
            </button>
            {cwd && (
              <label className="search">
                <Search />
                <input
                  id="search"
                  type="search"
                  placeholder="Search sessions"
                  value={q}
                  onChange={(e) => query(e.target.value)}
                  maxLength={500}
                />
                {!q && <kbd>Ctrl K</kbd>}
              </label>
            )}
            <div className="caption">
              Projects
              <button className="icon" title="Open project" onClick={() => project()}>
                <FolderPlus />
              </button>
            </div>
            <div className="roots">
              {p.roots.map((path) => (
                <button
                  key={path}
                  className={'row ' + (path === cwd ? 'selected' : '')}
                  title={path}
                  onClick={() => (path === cwd ? toggle('Projects') : project(path))}
                >
                  <FolderOpen />
                  <span className="truncate">{basename(path)}</span>
                  {running.some((x) => x.cwd === path) ? (
                    <i className="dot" />
                  ) : (
                    path === cwd && <ChevronDown />
                  )}
                </button>
              ))}
              {!cwd && <small>Open a folder to access its Claude Code sessions.</small>}
            </div>
            <div className="caption">
              Sessions
              {cwd && (
                <button
                  title="Refresh sessions"
                  className="icon"
                  onClick={() => {
                    if (c?.saved && !active(c)) void read(c)
                    refresh()
                  }}
                >
                  <RefreshCw className={searching ? 'spin' : ''} />
                </button>
              )}
            </div>
            <nav>
              {!items.length && !searching && <small>{q ? 'No matching sessions' : 'No sessions yet'}</small>}
              {items.map((s) => {
                const x = cache.get(s.id)
                return (
                  <button
                    key={s.id}
                    className={'row session ' + (s.id === c?.id ? 'selected' : '')}
                    title={s.title}
                    onClick={() => switchTo(s)}
                  >
                    {x && active(x) ? (
                      <i className={'dot ' + (x.approvals.length ? 'ask' : '')} />
                    ) : (
                      <MessageSquare />
                    )}
                    <span className="truncate">{s.title}</span>
                    <small>
                      {x?.approvals.length ? 'Ask' : x?.status === 'failed' ? 'Error' : age(s.time)}
                    </small>
                  </button>
                )
              })}
              {limit < list.length && <button onClick={() => setLimit(limit + 60)}>Show more</button>}
            </nav>
            <footer>
              <button className="row" onClick={() => toggle('Settings')}>
                <Settings2 />
                Settings<kbd>Ctrl ,</kbd>
              </button>
              <button className="row connected" onClick={() => toggle('Claude Code')}>
                <i className={'dot ' + (!info?.version ? 'ask' : '')} />
                Claude Code<small>{info?.version || 'Check'}</small>
              </button>
            </footer>
          </aside>
        )}
        <main inert={view === 'Settings'}>
          <header className="bar">
            {!sidebar && (
              <button className="icon" title="Show sidebar" onClick={() => side(true)}>
                <PanelLeft />
              </button>
            )}
            <button onClick={() => toggle('Projects')}>
              <Folder />
              {cwd ? basename(cwd) : 'Workspace'}
              <ChevronDown />
            </button>
            <span>/</span>
            <b className="truncate">{sessionName}</b>
            {c?.saved && (
              <button
                disabled={!!busy}
                title="Rename session"
                className="icon"
                onClick={() => toggle('Rename session')}
              >
                <Pencil />
              </button>
            )}
            <div className="spacer" />
            {cwd && (
              <>
                <button
                  disabled={!!busy || consoles.includes(cwd)}
                  title="Open native Claude Code"
                  className="icon"
                  onClick={terminal}
                >
                  <SquareTerminal />
                </button>
                <PanelButtons panels={panels} count={git?.changes.length || 0} refresh={refresh} />
              </>
            )}
          </header>
          <div className="body">
            <div className={'conversation ' + (!cwd ? 'welcome' : '')}>
              {!cwd ? (
                <div className="center onboard">
                  <Hero />
                  <h1>Open a project</h1>
                  <p>Choose a local folder to work with Claude Code.</p>
                  <button className="primary" onClick={() => project()}>
                    <FolderPlus />
                    Open folder
                  </button>
                  {!!recent.length && (
                    <section>
                      <div className="caption">Recent in Claude Code</div>
                      {recent.slice(0, 4).map((path) => (
                        <button key={path} className="row" onClick={() => project(path)}>
                          <Folder />
                          <span>{basename(path)}</span>
                          <small className="truncate">{path}</small>
                          <ArrowUpRight />
                        </button>
                      ))}
                    </section>
                  )}
                </div>
              ) : c && fresh ? (
                <>
                  <div className="emptyChat">
                    <div className="center">
                      <Hero />
                      <h1>What are we building?</h1>
                      <div className="suggestions">
                        {suggestions.map(([Icon, label, value]) => (
                          <button key={label} onClick={() => draft(value)}>
                            <Icon />
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="dock">{composer}</div>
                </>
              ) : (
                c && (
                  <>
                    <div
                      className="messages"
                      ref={scroll}
                      onScroll={(e) => {
                        const s = e.currentTarget
                        follow.current = s.scrollHeight - s.scrollTop - s.clientHeight < 72
                      }}
                    >
                      <div className="inner">
                        {c.more && (
                          <button disabled={c.loading} onClick={() => read(c, true)}>
                            <History />
                            Load earlier messages
                          </button>
                        )}
                        {c.loading && <small>Loading history…</small>}
                        <ReplySelection
                          key={c.id}
                          attach={(q) => {
                            c.quote = q
                            paint()
                            area.current?.focus()
                          }}
                        />
                        <Messages
                          status={c.status}
                          agents={c.agents}
                          rows={c.entries}
                          turn={c.review}
                          running={active(c) && !c.approvals.length && !c.waiting && c.status !== 'stopping'}
                          superMode={c.confirmedUltra}
                          count={c.entries.length}
                          cwd={cwd}
                          session={c.id}
                          zoom={zoom}
                        />
                        {active(c) && <Stream chat={c} follow={follow} />}
                        {active(c) && <Progress chat={c} />}
                        {visited && (
                          <div className="resultCard">
                            <Globe />
                            <span className="truncate">
                              {visited.name} · {visited.url}
                            </span>
                            <button onClick={() => web(visited.url)}>Open</button>
                          </div>
                        )}
                        {!!c.review?.changes.length && (
                          <div className="resultCard">
                            <FileCode2 />
                            <span
                              data-file={c.review.changes.length === 1 ? c.review.changes[0].path : undefined}
                            >
                              {c.review.changes.length} {c.review.changes.length === 1 ? 'file' : 'files'}{' '}
                              changed during turn
                            </span>
                            <Stats items={c.review.changes} />
                            <button onClick={() => panels.open('Review', 'turn')}>View changes</button>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="dock">
                      {c.approvals[0] && (
                        <Approve a={c.approvals[0]} id={c.id} key={c.approvals[0].requestId} />
                      )}
                      {composer}
                    </div>
                  </>
                )
              )}
              {consoles.includes(cwd) && (
                <small className="busy">Close the native console to continue here.</small>
              )}
              {busy && busy !== c && (
                <button className="busy" onClick={() => select(busy)}>
                  View running turn in this project <ArrowUpRight />
                </button>
              )}
            </div>
            {cwd && (
              <Panel
                git={git}
                panels={panels}
                cwd={cwd}
                computer={computer}
                chat={c}
                stop={stop}
                blocked={view === 'Context' || (!!view && !floating) || !!err || drag}
                refresh={refresh}
                attach={(name) => {
                  if (c) {
                    c.files = [...new Set([...c.files, name])]
                    update(c)
                    if (panels.wide || window.innerWidth < 1100) panels.choose('')
                  }
                }}
                review={
                  <Review
                    key={cwd}
                    cwd={cwd}
                    turn={c?.review}
                    git={git}
                    rev={rev}
                    request={panels.tabs.find((t) => t.kind === 'Review' && t.cwd === cwd)?.request}
                    refresh={refresh}
                    ask={() => {
                      draft('Review the current Git changes for bugs, regressions and missing tests.')
                      if (panels.wide) panels.choose('')
                    }}
                  />
                }
              />
            )}
          </div>
          <footer className="status">
            {cwd && (
              <button title={cwd} className="truncate" onClick={() => toggle('Projects')}>
                <Folder />
                {basename(cwd)}
              </button>
            )}
            <div className="spacer" />
            {c && (
              <Context
                key={c.id + String(view === 'Context')}
                usage={c.windowUsage}
                compact={c.compact}
                stale={active(c)}
                toggle={() => toggle('Context')}
                open={view === 'Context'}
                canCompact={
                  !!c.saved &&
                  !busy &&
                  !c.loading &&
                  !c.staging &&
                  !consoles.includes(cwd) &&
                  !c.draft &&
                  !c.files.length &&
                  !c.photos.length &&
                  !c.quote &&
                  !!(
                    c.info?.commands.includes('compact') ||
                    data.commands.some((v) => v.name === 'compact' && !v.terminal)
                  )
                }
                submit={() => {
                  c.draft = '/compact'
                  void send()
                }}
              />
            )}
            <Tokens total={c?.total} />
            <button onClick={() => toggle('Claude Code')}>
              <Globe />
              {data.gateway || info?.gateway || 'CLI configuration'}
            </button>
          </footer>
        </main>
        {view === 'Settings' && (
          <Settings
            prefs={p}
            c={c}
            version={info?.version}
            gateway={data.gateway || info?.gateway}
            permission={modeNames[label as Run['mode']] || label}
            model={availableModel}
            fallbackModels={!c && <Models data={data} model={p.model} pick={(id) => settings(p.theme, id)} />}
            terminal={terminal}
            view={(v) => {
              if (v === 'Model' || v === 'Permissions') panels.max(false)
              setView(v)
            }}
            change={async (theme) => {
              await api.settings(theme, p.model)
              setP({ ...p, theme })
            }}
            available={clawdAvailable}
            show={[
              showClawd,
              (v) => {
                localStorage.setItem('clawd.hidden', String(!v))
                setShowClawd(v)
              },
            ]}
            animate={[
              animate,
              (v) => {
                localStorage.setItem('clawd.still', String(!v))
                setAnimate(v)
              },
            ]}
            external={[
              external,
              (v) => {
                localStorage.setItem('links.external', String(v))
                setExternal(v)
              },
            ]}
            computer={[
              computer,
              (v) => {
                localStorage.setItem('deskdive.panel', String(v))
                setComputer(v)
                if (!v) for (const tab of panels.tabs) if (tab.kind === 'Computer Use') panels.close(tab)
              },
            ]}
          />
        )}
        {view && view !== 'Settings' && !floating && (
          <div
            className="veil"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setView('')
            }}
          >
            <section role="dialog">
              <header>
                {view}
                <button title="Close" className="icon" onClick={() => setView('')}>
                  <X />
                </button>
              </header>
              {view === 'Image preview' && preview && c && (
                <>
                  <img className="preview" src={preview.url} alt={preview.name} />
                  <p>{preview.name}</p>
                  {preview.id && (
                    <button onClick={() => removePhoto(c, preview)}>
                      <Trash2 />
                      Remove image
                    </button>
                  )}
                </>
              )}
              {view === 'Projects' && projects}
              {view === 'Rename session' && c && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    const name = new FormData(e.currentTarget).get('title') as string
                    await api.rename(cwd, c.id, name)
                    c.title = name
                    setView('')
                    refresh()
                  }}
                >
                  <input name="title" required maxLength={120} autoFocus defaultValue={c.title} />
                  <button className="primary">Save</button>
                </form>
              )}
              {view === 'Commands' && (
                <CommandList data={data} skills={c?.info?.skills || []} pick={insertCommand} />
              )}
              {view === 'Claude Code' && (
                <>
                  <div className="caption">Claude Code {info?.version}</div>
                  <p>{info?.error || info?.path}</p>
                  <p>
                    Gateway environment · {data.gateway || info?.gateway || 'CLI default'}
                    <br />
                    Authentication, hooks and provider settings come from Claude Code. Project settings can
                    override the environment.
                  </p>
                  <button className="row" onClick={() => api.config(cwd, 'user')}>
                    Open user settings
                    <ArrowUpRight />
                  </button>
                  {cwd && (
                    <>
                      {(['project', 'local', 'mcp', 'instructions'] as const).map((scope, i) => (
                        <button key={scope} className="row" onClick={() => api.config(cwd, scope)}>
                          {['Project settings & hooks', 'Local settings', '.mcp.json', 'CLAUDE.md'][i]}
                          <ArrowUpRight />
                        </button>
                      ))}
                      {c?.info && (
                        <>
                          <div className="caption">Last initialization</div>
                          <p>
                            {c.info.model} · {c.info.skills.length} skills
                          </p>
                          {c.info.mcp.map((m) => (
                            <p key={m}>{m}</p>
                          ))}
                        </>
                      )}
                      {c?.saved && (
                        <p>
                          Session · {c.id}
                          <CopyText value={c.id} />
                        </p>
                      )}
                    </>
                  )}
                </>
              )}
              {cwd && view === 'Claude Code' && (
                <>
                  <p>
                    Use the native console for interactive commands, sign-in, MCP setup, hooks and skills.
                    Close it before sending here.
                  </p>
                  <button className="primary" onClick={terminal}>
                    <Terminal />
                    Open Claude Code
                  </button>
                </>
              )}
            </section>
          </div>
        )}
        {(err || info?.error) && (
          <div className="toast">
            {err || info?.error}
            <button
              title="Dismiss"
              className="icon"
              onClick={() => {
                if (err) error('')
                else void api.info().then(setInfo)
              }}
            >
              {err ? <X /> : <RefreshCw />}
            </button>
          </div>
        )}
      </div>
    </Motion.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
