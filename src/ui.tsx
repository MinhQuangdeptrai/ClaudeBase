import { promptText } from './prompt-text'
import type { AgyPermissionMode } from './agy'
import { swarmComposerCommand } from './swarm'
import { SwarmPanel, SwarmSwitch } from './SwarmView'
import { AgyPet, useAgyPetPrefs } from './AgyPet'
import { RuntimeSelector, ModelMark } from './RuntimeSelector'
import { useMemo, lazy, Suspense } from 'react'
import type { NativeLaunch } from './api'
import { measurements, usePressure } from './performance'
import { Tabs, Manager, Projects, meta, editMeta, audit, type Tab, type Item } from './Sessions'
import { Chips, Navigator } from './Navigator'
const NativeView = lazy(async () => ({ default: (await import('./TerminalView')).TerminalView }))
import { ReplySelection } from './ReplySelection'
import { useEffect, useLayoutEffect, useState, useReducer, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { useAgy } from './AgyView'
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
import {
  chat,
  receive,
  active,
  age,
  basename,
  failStart,
  takeSubmission,
  settleSubmission,
  runtimeName,
  waitingForApproval,
  chatOwnerState,
  type DraftSubmission,
  type Chat,
} from './state'
import { FileMenu } from './Links'
import { Context } from './Context'
import { Settings } from './Settings'
import { Review, Stats } from './Review'
import { Messages, Approve, CopyText } from './messages'
import type { Prefs, Theme } from './api'
import { useWorkspaceGit } from './liveGit'
import type { Entry, Run, Session } from './shared'
import './style.css'
import './photos.css'
import './panels.css'
import './compact.css'
import './upgrade.css'
import { ProviderIndicator, useProviderUsage } from './ProviderUsage'
import { Progress } from './Processing'
import { Panel, PanelButtons, usePanels } from './Panel'
import { Models, shortModel as abbreviate, Efforts, EffortSlider, CommandList } from './Controls'
import { Clawd, Motion } from './Clawd'
import type { Catalog } from './catalog'

const api = window.base
window.addEventListener('error', () => {
  void api.telemetry('error').catch(() => {})
})
window.addEventListener('unhandledrejection', () => {
  void api.telemetry('rejection').catch(() => {})
})
const emptyRoots: string[] = []
const cache = new Map<string, Chat>()
const open = new Map<string, Chat>()
const selections = new Map<string, Partial<Chat>>()
const agyPermissionNames: Record<AgyPermissionMode, string> = {
  default: 'Default',
  auto: 'Auto',
  'full-access': 'Full access',
}
const modeNames = {
  manual: 'CLI default',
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
function App() {
  const [rev, refresh] = useReducer((x) => x + 1, 0)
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

  const [tabs, setTabs] = useState<Tab[]>(() => JSON.parse(localStorage.getItem('tabs') || '[]'))
  const [native, setNative] = useState<{ chat: Chat; launch: NativeLaunch; command?: string }[]>([])
  const consoles = native.map((n) => n.chat.cwd)
  const [dashboard, manage] = useState(true)
  const [jump, target] = useState<{ id: string; hit: string }>()
  const { low, upgrade } = usePressure()
  const focusTime = useRef(0)
  const pendingGo = useRef(0)
  function recordTabs(list: Tab[]) {
    const safe = list
      .filter((t) => t.saved || cache.get(t.id)?.saved || t.manager)
      .map(({ id, cwd, manager }) => ({
        id,
        cwd,
        manager,
        saved: cache.get(id)?.saved ?? true,
        title: manager ? 'Manager Clawd' : 'Session',
      }))
    localStorage.setItem('tabs', JSON.stringify(safe.slice(-50)))
  }
  useEffect(() => {
    if (p) recordTabs(tabs.filter((t) => p.roots.includes(t.cwd)))
  }, [tabs, p, rev])
  useEffect(() => {
    const update = () => void api.info().then(setInfo)
    window.addEventListener('version', update)
    return () => window.removeEventListener('version', update)
  }, [])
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
  const agyPet = useAgyPetPrefs()
  const [showClawd, setShowClawd] = useState(() => localStorage.getItem('clawd.hidden') !== 'true')
  const [clawdAvailable, setClawdAvailable] = useState<boolean>()
  const [data, setData] = useState<Catalog>({ model: '', models: [], commands: [] })
  const [checking, setChecking] = useState(false)

  const [mode, setMode] = useState<Run['mode']>('bypassPermissions')
  const [highlight, highlightRow] = useState(0)
  const [dismissed, dismiss] = useState(false)

  const [, paint] = useReducer((x) => x + 1, 0)
  function issue(x: Chat, field: keyof NonNullable<Chat['issues']>, message?: string) {
    if (message) (x.issues ??= {})[field] = message
    else if (x.issues) delete x.issues[field]
    paint()
  }
  function finishDraft(x: Chat, status: 'done' | 'failed' | 'stopped', message?: string) {
    const sent = settleSubmission(x, status)
    if (!sent) return
    if (status === 'done') {
      for (const image of sent.photos) void api.removeImage(x.id, image.id).catch(() => {})
      return
    }
    const retained =
      sent.photos.length || sent.files.length || sent.quote
        ? 'Draft and attachments retained.'
        : 'Draft retained.'
    issue(
      x,
      'composer',
      (message || (status === 'stopped' ? 'Request stopped.' : 'Request failed.')) + ' ' + retained,
    )
  }

  const area = useRef<HTMLTextAreaElement>(null),
    scroll = useRef<HTMLDivElement>(null),
    follow = useRef(true)
  const cwd = p?.cwd || ''
  const c = open.get(cwd)
  const provider = useProviderUsage(
    cwd,
    c?.runtime || 'claude',
    c?.status === 'done' ? c.lastEvent : undefined,
  )
  const panels = usePanels(cwd, p?.roots || emptyRoots)
  const agy = useAgy(p, () => {
    setView('')
    panels.choose('')
    panels.max(false)
    if (c && enabled) {
      void api.panelAccess(c.id, false)
      allowPanels('')
    }
  })
  const [access, allowPanels] = useState('')
  const [requested, showPanel] = useState<Extract<import('./shared').RunEvent, { type: 'panel' }>>()
  const enabled =
    !!c &&
    c.runtime !== 'agy' &&
    !c.manager &&
    (access === c.id || (!active(c) && mode === 'bypassPermissions' && !c.panelsOff))
  useEffect(() => {
    if (access && c?.id !== access) {
      void api.panelAccess(access, false)
      allowPanels('')
    }
  }, [c, access])
  async function toggleAccess() {
    if (!c) return
    panels.setMenu(false)
    const granted = await api.panelAccess(c.id, !enabled)
    if (granted && elected() !== c) {
      void api.panelAccess(c.id, false)
      return
    }
    c.panelsOff = !granted
    allowPanels(granted ? c.id : '')
  }
  const git = useWorkspaceGit(
    cwd,
    rev,
    panels.visibleTabs.some((t) => t.kind === 'Files' || t.kind === 'Review'),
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
  const availableModel = (c?.model ?? p?.model) || data.model || c?.info?.model || 'CLI default'
  const capabilities = data.models.find((m) => m.id === availableModel)
  const effortKey = 'claude.effort:' + availableModel
  const storedEffort = localStorage.getItem(effortKey) as Run['effort']
  const requestedEffort = c?.effort ?? (c?.manager ? undefined : storedEffort || undefined)
  const selectedEffort =
    !capabilities?.locked && requestedEffort && capabilities?.effort?.includes(requestedEffort)
      ? requestedEffort
      : undefined
  const typed = c?.draft || ''
  const suggestionsForSlash =
    c?.runtime !== 'agy' && !view && !dismissed && /^\/[\w:-]*$/.test(typed)
      ? data.commands.filter((s) => s.name.toLowerCase().startsWith(typed.slice(1).toLowerCase())).slice(0, 5)
      : []
  function insertCommand(name: string, isTerminal: boolean) {
    setView('')
    dismiss(true)
    if (name === 'btw') {
      draft('/btw ')
      return
    }
    if (isTerminal) {
      if (c && /^\/[\w:-]*$/.test(c.draft)) c.draft = ''
      terminal(name)
    } else draft('/' + name + (name === 'effort' ? ' status' : ' '))
  }
  const checkEffort = view === 'Effort'
  const verifyEffort =
    (checkEffort && c?.runtime !== 'agy') ||
    (!!requestedEffort && c?.runtime !== 'agy' && !capabilities?.effort?.length && !agy.active)
  const floating = checkEffort || view === 'Model' || view === 'Permissions' || view === 'Context'
  const effective = c && active(c) ? c.info?.permission : undefined
  const label = c?.manager ? 'Read only' : effective === 'default' ? 'manual' : effective || mode
  const shortModel =
    capabilities?.name && capabilities.name !== availableModel && capabilities.name.length < 32
      ? capabilities.name
      : abbreviate(availableModel)
  const pop = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const node = pop.current
    if (!node || !['Model', 'Effort'].includes(view)) return
    const trigger = node.parentElement!.querySelector<HTMLElement>(
      view === 'Model' ? '[data-model-trigger]' : '[data-effort-trigger]',
    )
    if (!trigger) return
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
      .catalog(cwd, verifyEffort)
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
  }, [cwd, !!p, rev, c?.info, view === 'Commands' || view === 'Model' || view === 'Effort', verifyEffort])
  const running = [...cache.values()].filter(active)
  const busy = c?.manager
    ? active(c)
      ? c
      : undefined
    : running.find((x) => x.cwd === cwd && !x.manager && !x.side)
  const [tabMenu, showMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  useEffect(() => {
    if (!tabMenu) return
    const close = (e: Event) => {
      if (!(e.target as HTMLElement)?.closest?.('.viewMenu')) showMenu(null)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [tabMenu])
  const btw = /^\/btw(?:\s|$)/.test(typed.trim())
  const secondary = useMemo(
    () => (c ? (c.secondary ??= Object.assign(chat(c.cwd), { side: true })) : undefined),
    [c],
  )
  const sideLog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sideLog.current
    if (el) el.scrollTop = el.scrollHeight
  }, [secondary?.entries.length, secondary?.status, panels.active?.id])
  useEffect(() => {
    if (!requested) return
    const { id, token, command } = requested
    const { panel, path, line, scope, draft } = command
    const reject = () => {
      void api.panelReady(token, false)
      showPanel(undefined)
    }
    if (!c || c.id !== id || !enabled || !active(c) || view || err || drag || c.status === 'stopping')
      return reject()
    if (panel === 'Side Chat' && draft) {
      if (!secondary || secondary.draft || active(secondary)) return reject()
      secondary.draft = draft
    }
    const arg =
      panel === 'Files' && path
        ? JSON.stringify({ path, line })
        : panel === 'Review'
          ? JSON.stringify({ path, scope: scope || 'Uncommitted' })
          : undefined
    panels.max(false)
    panels.open(panel, arg)
    if (panel === 'Review') refresh()
    let done = false
    const finish = () => {
      if (done) return
      done = true
      const visible =
        document.querySelector('.toolpanel .paneltab.selected button[title]')?.getAttribute('title') === panel
      void api.panelReady(token, visible && elected() === c)
      showPanel(undefined)
    }
    // Chromium pauses requestAnimationFrame while minimized; fall back to a timer.
    const timer = window.setTimeout(finish, 80)
    const frame = requestAnimationFrame(() => requestAnimationFrame(finish))
    return () => {
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
    }
  }, [requested])
  const current = useRef(cwd)
  current.current = cwd

  const currentTerminal = native.find((n) => n.chat === c)
  const blockingTerminal = !c?.manager ? native.find((n) => n.chat !== c && n.chat.cwd === cwd) : undefined
  const ownsTerminal = !!currentTerminal
  const terminalOwner = currentTerminal || blockingTerminal
  const inputOwner = terminalOwner?.chat || (c && active(c) ? c : busy)
  const boardBlock =
    !c || c.runtime !== 'agy' || ownsTerminal
      ? undefined
      : inputOwner
        ? runtimeName(inputOwner.runtime) +
          ' · ' +
          (terminalOwner
            ? 'Native CLI owns the workspace.'
            : 'Chat owns the workspace. ' + chatOwnerState(inputOwner) + '.')
        : !c.agyId || c.loading
          ? 'Wait for Antigravity to open this conversation.'
          : undefined
  const isNative = !!c?.nativeView
  const terminalVisible = ownsTerminal && isNative
  const readOnly = ownsTerminal || isNative
  function chatView() {
    if (!c) return
    c.nativeView = false
    c.nativeCommand = undefined
    issue(c, 'owner')
    if (!ownsTerminal) requestAnimationFrame(() => area.current?.focus())
  }
  // ConPTY keeps its own event stream. Chat can only read saved CLI messages.
  useEffect(() => {
    if (!c || !ownsTerminal || isNative) return
    let live = true
    const sync = () => {
      if (!live || document.hidden || c.loading || c.nativeRefresh || c.nativeEnding) return
      c.nativeRefresh = api
        .stamp(c.cwd, c.id)
        .then(async (stamp) => {
          if (live && stamp && (!c.entries.length || stamp !== c.stamp) && !c.loading && !c.nativeEnding) {
            c.saved = true
            await read(c)
          }
        })
        .catch(() => {})
        .finally(() => {
          c.nativeRefresh = undefined
        })
    }
    sync()
    const timer = setInterval(sync, 3000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [c, ownsTerminal, isNative])
  const visibleTabs = tabs.filter((t) => p?.roots.includes(t.cwd))
  function prune() {
    let bytes = 0
    const size = (x: Chat) =>
      x.entries.reduce((n, e) => n + (e.text.length + (e.patch?.length ?? 0)) * 2 + 260, 0)
    for (const x of cache.values()) bytes += size(x)
    for (const [key, x] of cache) {
      if (cache.size <= 12 && bytes < 32 * 1048576) break
      if (
        x === elected() ||
        x === elected()?.secondary ||
        x.secondary?.draft ||
        (x.secondary && active(x.secondary)) ||
        x.loading ||
        active(x) ||
        x.queued ||
        x.nativeView ||
        x.draft ||
        x.files.length ||
        x.photos.length ||
        x.quote ||
        x.staging ||
        native.some((n) => n.chat === x)
      )
        continue
      if (open.get(x.cwd) === x) open.delete(x.cwd)
      const { model, mode, effort, ultracode, thinking, panel, wide, scroll } = x
      selections.set(x.id, { model, mode, effort, ultracode, thinking, panel, wide, scroll })
      if (selections.size > 100) selections.delete(selections.keys().next().value!)
      bytes -= size(x)
      releasePictures(x.entries)
      cache.delete(key)
    }
    measurements.cache = cache.size
    measurements.bytes = bytes
  }
  async function go(t: Tab | Item, create = false) {
    const ticket = ++pendingGo.current
    if (!p?.roots.includes(t.cwd)) return
    if (cwd !== t.cwd) {
      const prefs = await api.project(t.cwd)
      if (ticket !== pendingGo.current) return
      setP(prefs)
      setList([])
      query('')
    }
    if (!t.id && !create) {
      const old = open.get(t.cwd)
      if (old) {
        select(old)
        return
      }
      const id = p.selected[t.cwd]
      if (id) {
        switchTo({ id, title: 'Session', time: 0 }, t.cwd)
        return
      }
    }
    const id = t.id
    if ('hit' in t && t.hit) target({ id, hit: t.hit })
    const cached = cache.get(id)
    if (cached?.side) return error('Open Side Chat in the original tab.')
    if (cached && cached.cwd === t.cwd) {
      select(cached)
      return
    }
    if (!id) {
      select(chat(t.cwd))
      return
    }
    const x = chat(t.cwd, { id, title: t.title, time: 'time' in t ? t.time : 0 })
    x.manager = id === localStorage.getItem('manager.id')
    if ('saved' in t && !t.saved) x.saved = false
    select(x)
    if (x.saved) void read(x)
  }
  function create(cwd: string) {
    void go({ id: '', cwd, title: 'New session', saved: false }, true)
  }
  function home() {
    const previous = localStorage.getItem('manager.id')
    const root = localStorage.getItem('manager.root')
    manage(true)
    if (previous && root && p?.roots.includes(root)) {
      void go({
        id: previous,
        cwd: root,
        title: 'Manager Clawd',
        manager: true,
        saved: localStorage.getItem('manager.saved') === previous,
      })
      return
    }
    const x = chat(cwd)
    x.title = 'Manager Clawd'
    x.manager = true
    localStorage.setItem('manager.id', x.id)
    localStorage.setItem('manager.root', cwd)
    select(x)
  }
  async function removeSession(id: string) {
    const x = cache.get(id)
    if (id === localStorage.getItem('manager.id') || x?.side || x?.manager || !cwd) return
    if (
      x &&
      (active(x) ||
        x.loading ||
        x.staging ||
        x.queued ||
        native.some((n) => n.chat === x) ||
        (x.secondary && active(x.secondary)))
    )
      return error('Stop the active session or Side Chat before deleting.')
    if (x && (x.draft || x.files.length || x.photos.length || x.quote || x.secondary?.draft))
      return error('Save or clear your draft before deleting this session.')
    try {
      await api.deleteSession(cwd, id)
      const selected = open.get(cwd)?.id === id
      if (x) {
        releasePictures(x.entries)
        if (x.secondary) {
          releasePictures(x.secondary.entries)
          cache.delete(x.secondary.id)
        }
      }
      cache.delete(id)
      selections.delete(id)
      if (selected) open.delete(cwd)
      if (access === id) allowPanels('')
      setTabs((rows) => rows.filter((t) => t.id !== id))
      setList((rows) => rows.filter((t) => t.id !== id))
      setP((prev) => {
        if (!prev) return prev
        const selected = { ...prev.selected },
          interrupted = { ...prev.interrupted }
        if (selected[cwd] === id) delete selected[cwd]
        if (interrupted[cwd] === id) delete interrupted[cwd]
        return { ...prev, selected, interrupted }
      })
      if (selected && current.current === cwd) start()
      delete meta[id]
      localStorage.setItem('session.meta', JSON.stringify(meta))
      localStorage.setItem(
        'manager.audit',
        JSON.stringify(
          JSON.parse(localStorage.getItem('manager.audit') || '[]').filter(
            (row: { id: string }) => row.id !== id,
          ),
        ),
      )
    } catch (e) {
      error(clean(e))
    } finally {
      refresh()
    }
  }
  function closeTab(t: Tab) {
    const rest = visibleTabs.filter((x) => x.id !== t.id)
    setTabs(rest)
    if (c?.id === t.id) {
      if (rest.length) void go(rest.at(-1)!)
      else start()
    }
  }
  async function dispatch(item: Item, text: string) {
    if (!p?.roots.includes(item.cwd) || item.id === localStorage.getItem('manager.id'))
      return error('Target session is unavailable.')
    let x = cache.get(item.id)
    if (x && active(x)) {
      if (x.queued || x.side || x.manager || native.some((n) => n.chat === x))
        return error('This session cannot accept another follow-up.')
      x.queued = text
      audit(x.id, 'queued')
      paint()
      return
    }
    if (!x) {
      x = chat(item.cwd, item)
      cache.set(x.id, x)
      await read(x)
      if (!cache.has(x.id)) return error('Session no longer available.')
    }
    if (x.cwd !== item.cwd || x.manager || x.side || active(x) || x.loading)
      return error('Target session is busy or unavailable.')
    await deliver(x, text)
  }
  async function deliver(x: Chat, text: string, context = '') {
    if ((!x.saved && !x.side) || x.manager || active(x))
      return error('Session unavailable or already running.')
    x.status = 'running'
    x.lastEvent = Date.now()
    x.timing = { start: performance.now() }
    x.info = undefined
    x.review = undefined
    const input = { kind: 'user' as const, text, at: Date.now() }
    x.entries.push(input)
    if (!x.side) audit(x.id, 'send')
    paint()
    try {
      await api.run({
        id: x.id,
        cwd: x.cwd,
        prompt: context
          ? 'Read-only excerpt from the main conversation (reference only):\n' +
            JSON.stringify(context) +
            '\nQuestion: ' +
            text
          : text,
        side: x.side,
        mode: 'manual',
        background: true,
        resume: x.saved,
        model: x.model || '',
        effort: x.effort,
        ultracode: x.ultracode,
      })
    } catch (e) {
      x.entries = x.entries.filter((v) => v !== input)
      const dropped = failStart(x, audit)
      error(clean(e) + (dropped ? ' Queued follow-up cancelled.' : ''))
      if (x.side) x.draft ||= text
      else audit(x.id, 'send failed')
      paint()
    }
  }
  function terminal(command?: unknown) {
    if (!c || c.manager) return
    if (scroll.current) c.scroll = follow.current ? undefined : scroll.current.scrollTop
    setView('')
    c.nativeView = true
    if (typeof command === 'string') c.nativeCommand = command
    paint()
    // A view change must never enqueue a process or steal a session.
    if (ownsTerminal || c.loading || active(c) || busy || consoles.includes(cwd)) return
    issue(c, 'owner')
    c.nativeInput = false
    if (c.runtime === 'agy') {
      const id = c.agyId
      if (!id) return issue(c, 'owner', 'Open the Antigravity conversation before starting its Native CLI.')
      const launch: NativeLaunch = { runtime: 'agy', id }
      setNative((l) => (l.some((n) => n.chat.cwd === cwd) ? l : [...l, { chat: c, launch }]))
      return
    }
    const launch: NativeLaunch = {
      id: c.id,
      resume: c.claudeNative ?? c.saved,
      model: c.model ?? p?.model ?? '',
      mode,
      effort: selectedEffort,
      ultracode: c.ultracode,
    }
    setMode(launch.mode)
    setNative((l) =>
      l.some((n) => n.chat.cwd === cwd) ? l : [...l, { chat: c, launch, command: c.nativeCommand }],
    )
  }
  function swarmBoard() {
    if (!c || c.runtime !== 'agy') return false
    if (boardBlock) {
      panels.open('Swarm Board')
      return false
    }
    c.swarmBoardRequest = (c.swarmBoardRequest || 0) + 1
    issue(c, 'swarm')
    panels.choose('')
    terminal()
    return true
  }
  async function exited(x: Chat, code: number, reason?: string) {
    x.nativeEnding = true
    x.nativeInput = false
    issue(
      x,
      'owner',
      code !== 0
        ? reason
          ? clean(reason)
          : runtimeName(x.runtime) + ' Native CLI exited with code ' + code + '.'
        : undefined,
    )
    await x.nativeRefresh
    try {
      const stamp = await api.stamp(x.cwd, x.id)
      if (stamp) {
        const last = x.entries.findLast((e) => e.kind === 'assistant' && !e.parent)
        const previous = x.confirmedUltra
        x.saved = true
        x.stamp = stamp
        x.info = undefined
        x.windowUsage = undefined
        x.review = undefined
        x.status = 'idle'
        await read(x)
        if (
          last?.messageId &&
          last.messageId === x.entries.findLast((e) => e.kind === 'assistant' && !e.parent)?.messageId
        )
          x.confirmedUltra = previous
      }
    } catch (e) {
      issue(x, 'owner', 'Could not reload the conversation. ' + clean(e))
    } finally {
      x.nativeEnding = false
      x.nativeView = false
      x.nativeCommand = undefined
      x.swarmBoardRequest = undefined
      setNative((l) => l.filter((n) => n.chat !== x))
      refresh()
    }
  }
  useLayoutEffect(() => {
    if (!p) return
    if (!measurements.startup) measurements.startup = Math.round(performance.now())
    if (!c || terminalVisible || c.loading) return
    if (focusTime.current) {
      measurements.switchMs = +(performance.now() - focusTime.current).toFixed(1)
      focusTime.current = 0
    }
    if (scroll.current && c.scroll != null && !follow.current) scroll.current.scrollTop = c.scroll
  }, [c, c?.loading, p, isNative, ownsTerminal])
  useEffect(() => {
    if (!c || jump?.id !== c.id || c.loading || active(c) || isNative) return
    const node = Array.from(scroll.current?.querySelectorAll<HTMLElement>('.turnGroup') || []).find((n) =>
      n.dataset.ids?.split(' ').includes(jump.hit),
    )
    if (!node && c.more) {
      void read(c, true)
      return
    }
    if (node) {
      follow.current = false
      node.querySelector<HTMLButtonElement>('.trace[aria-expanded=false]')?.click()
      node.scrollIntoView({ block: 'center' })
      node.animate([{ background: 'var(--over)' }, { background: 'transparent' }], 1200)
    }
    target(undefined)
  }, [jump, c, c?.entries, c?.loading, isNative])

  function select(x: Chat) {
    agy.hide()
    focusTime.current = performance.now()
    if (c && c !== x) {
      if (enabled) {
        void api.panelAccess(c.id, false)
        allowPanels('')
      }
      c.panel = panels.active?.id || ''
      c.wide = panels.wide
    }
    if (x.panel !== undefined) {
      const tab = panels.tabs.find(
        (t) => t.id === x.panel && !t.parked && (t.cwd === x.cwd || t.kind === 'Browser'),
      )
      panels.choose(tab?.id || '')
      panels.max(!!tab && !!x.wide)
    }
    if (c && c !== x && scroll.current) c.scroll = follow.current ? undefined : scroll.current.scrollTop
    if (x.id === localStorage.getItem('manager.id')) x.manager = true
    const prefs = selections.get(x.id)
    if (!cache.has(x.id) && prefs) Object.assign(x, prefs)
    x.model ??= p?.model
    setMode(x.manager ? 'manual' : x.mode || 'bypassPermissions')
    setTabs((old) =>
      old.some((t) => t.id === x.id)
        ? old
        : [
            ...old,
            {
              id: x.id,
              title: x.saved ? x.title : 'New session',
              cwd: x.cwd,
              saved: x.saved,
              manager: x.manager,
            },
          ],
    )
    cache.delete(x.id)
    if (x.saved && !active(x) && !x.loading && !native.some((n) => n.chat === x) && x.entries.length) {
      void api.stamp(x.cwd, x.id).then((stamp) => {
        if (!active(x) && !x.loading && cache.get(x.id) === x && stamp && x.stamp && stamp !== x.stamp)
          void read(x)
        if (stamp) x.stamp = stamp
      })
    }
    dismiss(false)
    highlightRow(0)
    cache.set(x.id, x)
    open.set(x.cwd, x)
    follow.current = x.scroll == null
    setView('')
    paint()
    void api.select(x.cwd, x.saved || x.entries.length ? x.id : '')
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
      if (!more && h.link) {
        const link = h.link
        x.runtime = link.runtime
        x.agyId = link.agy
        x.title = link.title
        x.claudeNative = !!link.claude
        const prefs = await api.prefs()
        const row = prefs.agy?.find((t) => t.link === x.id && t.cwd === x.cwd)
        x.agyModel = row?.model
        x.agyEffort = row?.effort
        x.agyMode = row?.permissionMode
        const cfg = JSON.parse(link.settings)
        if (!x.manager && !x.mode && typeof cfg.mode === 'string' && Object.hasOwn(modeNames, cfg.mode)) {
          x.mode = cfg.mode as Run['mode']
          if (x === elected()) setMode(x.mode)
        }
        if (typeof cfg.model === 'string') {
          x.model = cfg.model
          x.effort = cfg.effort
          x.ultracode = cfg.ultracode
          x.thinking = cfg.thinking
        }
      }
      const el = scroll.current,
        prev = el?.scrollHeight || 0
      if (!more) {
        releasePictures(x.entries)
        x.total = h.total
        if (!active(x)) x.swarmRequest = h.swarmRequest
      }
      if (!more)
        x.confirmedUltra = h.entries.findLast((row) => row.kind === 'assistant' && !row.parent)?.ultra
      x.entries = more ? [...h.entries, ...x.entries] : h.entries
      if (!more) x.stamp = await api.stamp(x.cwd, x.id)
      x.more = h.more
      x.offset = h.next
      if (more && el && elected() === x)
        requestAnimationFrame(() => {
          if (scroll.current === el && elected() === x) el.scrollTop += el.scrollHeight - prev
        })
    } catch (e) {
      error(clean(e))
      if (more) x.more = false
    } finally {
      x.loading = false
      paint()
      if (
        !more &&
        x.runtime === 'agy' &&
        !x.agyConfig &&
        x === elected() &&
        !active(x) &&
        !x.acp &&
        !native.some((n) => n.chat === x)
      )
        void changeRuntime(x, 'agy')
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
    agy.hide()
    const path = prefs.cwd
    setTabs((t) => t.filter((item) => prefs.roots.includes(item.cwd)))
    setP(prefs)
    setView('')
    query('')
    setList([])

    setMode('bypassPermissions')
    if (!path) {
      void api.discover().then(setRecent)
      return
    }
    const id = prefs.selected[path]
    if (open.has(path)) select(open.get(path)!)
    else {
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
    if (!c || readOnly || !files.length || active(c)) return
    c.staging++
    issue(c, 'attachment')
    try {
      for (const file of files) {
        try {
          const photo = await stage(c.id, file)
          if (cache.has(c.id)) c.photos.push(photo)
          else discard(c.id, photo)
        } catch (e) {
          issue(c, 'attachment', (file.name || 'Pasted image') + ' · ' + clean(e))
        }
      }
    } finally {
      c.staging--
      update(c)
    }
  }
  function removePhoto(x: Chat, f: Photo) {
    x.photos = x.photos.filter((i) => i.id !== f.id)
    issue(x, 'attachment')
    discard(x.id, f)
    setView('')
    previewImage(undefined)
    paint()
  }
  function sendSide(text: string) {
    if (!secondary || !c || !text.trim()) return
    if (active(secondary)) return error('Side Chat is still running.')
    cache.set(secondary.id, secondary)
    secondary.model ??= c.model || p?.model
    const context = secondary.includeContext
      ? c.entries
          .filter((e) => !e.parent && !e.buffered && (e.kind === 'user' || e.kind === 'assistant'))
          .slice(-4)
          .map((e) => e.kind + ': ' + e.text)
          .join('\n')
          .slice(-4000)
      : ''
    secondary.includeContext = false
    void deliver(secondary, text.trim(), context)
  }
  useEffect(() => {
    if (!c || c.manager) return
    const sync = () => {
      void api
        .contextSize(c.cwd, c.id)
        .then((result) => {
          c.contextSize = Math.ceil(result.chars / 4)
          c.sharing = result.share
          paint()
        })
        .catch((e) => error(clean(e)))
    }
    if (!active(c)) sync()
    window.addEventListener('memory-update', sync)
    return () => window.removeEventListener('memory-update', sync)
  }, [c, c?.status])
  useEffect(() => {
    const fresh = () => {
      if (!cwd) return
      const x = chat(cwd)
      select(x)
      void changeRuntime(x, 'agy')
    }
    const linked = (e: Event) => {
      const { cwd: path, id, draft } = (e as CustomEvent).detail
      if (path !== cwd) return
      const x = chat(path, { id, title: 'Antigravity', time: 0 })
      x.draft = draft
      select(x)
      void read(x)
      refresh()
    }
    window.addEventListener('legacy-linked', linked)
    window.addEventListener('new-agy', fresh)
    return () => {
      window.removeEventListener('legacy-linked', linked)
      window.removeEventListener('new-agy', fresh)
    }
  }, [cwd, c])
  function progress(x: Chat, msg: string) {
    x.transition = msg
    paint()
    if (msg === 'Ready')
      setTimeout(() => {
        if (x.transition === 'Ready') {
          x.transition = undefined
          paint()
        }
      }, 2400)
  }
  async function changeRuntime(
    x: Chat,
    next: 'agy' | 'claude',
    model?: string,
    effort?: string,
    permissionMode?: AgyPermissionMode,
  ) {
    if (x.loading) return
    if (active(x)) {
      x.pendingRuntime = next
      x.waitForSwitch = false
      paint()
      return
    }
    setView('')
    x.loading = true
    issue(x, 'control')
    const old = x.runtime || 'claude'
    const previous = x.agyConfig
    progress(x, 'Preparing context…')
    try {
      const handle = await api.link(x.cwd, x.id, next)
      x.agyId = handle
      if (next === 'agy') {
        x.acp = crypto.randomUUID()
        progress(
          x,
          model || effort || permissionMode ? 'Confirming native settings…' : 'Restoring native session…',
        )
        const result = await api.agyRun({
          id: handle,
          link: x.id,
          execution: x.acp,
          cwd: x.cwd,
          configure: true,
          model: model || x.agyModel,
          effort,
          ...(permissionMode && { permissionMode }),
        })
        x.agyModel = result.model
        x.agyEffort = result.effort
        x.agyMode = result.permissionMode
      }
      x.runtime = next
      if (next === 'claude') x.swarmArmed = false
      progress(x, next === 'agy' ? 'Ready' : 'Claude Code · resumes on send')
      if (next === 'claude')
        setTimeout(() => {
          if (x.transition?.startsWith('Claude Code')) {
            x.transition = undefined
            paint()
          }
        }, 2400)
    } catch (e) {
      if (old !== next) await api.link(x.cwd, x.id, old).catch(() => {})
      x.agyConfig = previous
      x.transition = undefined
      if (next === 'agy' && old === 'agy' && !x.agyConfig) {
        x.agyModel = undefined
        x.agyEffort = undefined
      }
      issue(x, 'control', clean(e))
    } finally {
      x.loading = false
      x.acp = undefined
      paint()
    }
  }
  useEffect(() => {
    if (c?.runtime === 'agy' && !c.agyConfig && !c.loading && !active(c) && !ownsTerminal && c.agyId)
      void changeRuntime(c, 'agy')
  }, [c])
  useEffect(
    () =>
      api.onAgy((e) => {
        const x = [...cache.values()].find((t) => t.agyId === e.id && t.acp === e.execution)
        if (!x) return
        if (e.type === 'configuration' && e.configuration)
          x.agyConfig = { ...e.configuration, swarm: e.configuration.swarm ?? x.agyConfig?.swarm }
        if (!active(x)) {
          paint()
          return
        }
        x.lastEvent = Date.now()
        if (e.type === 'ready') {
          x.turn = { started: Date.now() }
          x.saved = true
          x.transition = undefined
        }
        if (e.type === 'permission') {
          x.agyPermission = e
          issue(x, 'approval')
        }
        if (e.type === 'model') x.agyModel = e.text
        if (e.type === 'assistant') {
          x.partial += e.text
          return
        }
        if (e.type === 'tool') {
          const prior = e.key && x.entries.findLast((row) => row.runtime === 'agy' && row.toolId === e.key)
          if (prior) {
            prior.text = e.text
            paint()
            return
          }
          if (x.partial)
            x.entries.push({
              kind: 'assistant',
              text: x.partial,
              model: x.agyModel,
              runtime: 'agy',
              buffered: true,
            })
          x.partial = ''
          x.entries.push({
            kind: 'tool',
            runtime: 'agy',
            tool: 'Antigravity',
            toolId: e.key,
            text: e.text,
            at: Date.now(),
          })
        }
        paint()
      }),
    [],
  )
  async function respondAgy(x: Chat, yes: boolean) {
    if (!x.acp || !x.agyId || !x.agyPermission?.key) return
    const pending = x.agyPermission
    issue(x, 'approval')
    try {
      await api.agyApprove(x.agyId, x.acp, x.agyPermission.key, yes)
      if (pending === x.agyPermission) x.agyPermission = undefined
    } catch (e) {
      if (pending === x.agyPermission) issue(x, 'approval', clean(e))
    }
    paint()
  }
  async function sendAgy(x: Chat, prompt: string, submission: DraftSubmission, swarm = false) {
    x.acp = crypto.randomUUID()
    x.claudeNative ??= x.saved
    progress(x, 'Transferring relevant updates…')
    let failure: string | undefined
    try {
      const result = await api.agyRun({
        cwd: x.cwd,
        id: x.agyId!,
        execution: x.acp,
        link: x.id,
        prompt: prompt || 'See attached images.',
        contextOptions: submission.contextOptions,
        model: x.agyModel,
        effort: x.agyEffort,
        imageIds: submission.photos.map((f) => f.id),
        ...(swarm && { swarm: true as const }),
      })
      x.agyModel = result.model
      x.status = result.state === 'done' ? 'done' : 'stopped'
      if (x.status === 'stopped')
        x.entries.push({ kind: 'notice', text: 'Antigravity interrupted. Check partial changes.' })
    } catch (e) {
      x.status = 'failed'
      failure = clean(e)
      x.entries.push({ kind: 'error', runtime: 'agy', text: failure })
      if (swarm) issue(x, 'swarm', failure)
    } finally {
      if (x.partial)
        x.entries.push({
          kind: 'assistant',
          text: x.partial,
          runtime: 'agy',
          model: x.agyModel,
          at: Date.now(),
        })
      x.partial = ''
      for (const row of x.entries) if (row.buffered) delete row.buffered
      const outcome = x.status === 'done' ? 'done' : x.status === 'stopped' ? 'stopped' : 'failed'
      submission.entry.end = { status: outcome }
      finishDraft(x, outcome, failure)
      x.turn = undefined
      if (swarm) x.swarmRequest = x.status === 'done' ? 'done' : x.status === 'stopped' ? 'stopped' : 'failed'
      x.acp = undefined
      x.agyPermission = undefined
      x.transition = undefined
      issue(x, 'approval')
      refresh()
      paint()
      if (x.pendingRuntime) {
        const next = x.pendingRuntime
        x.pendingRuntime = undefined
        if (x.waitForSwitch) void changeRuntime(x, next)
        x.waitForSwitch = false
      } else if (x.queue?.length) {
        if (outcome === 'done') {
          const next = x.queue.shift()!
          audit(x.id, 'dispatched')
          queueMicrotask(() => {
            if (!active(x) && x.runtime === 'agy') {
              x.draft = next
              paint()
              if (c === x) void send()
            } else {
              x.queue = [next, ...(x.queue || [])]
              paint()
            }
          })
        } else if (!x.issues?.composer) {
          issue(x, 'composer', 'Prompt queue paused because the preceding turn did not complete.')
        }
      }
    }
  }
  async function send() {
    const x = c
    if (!x) return
    const swarmCommand = x?.runtime === 'agy' ? swarmComposerCommand(x.draft) : undefined
    if (swarmCommand?.kind === 'board') {
      if (swarmBoard()) x.draft = ''
      return
    }
    if (readOnly) return issue(x, 'owner', 'Switch to the input owner to send this draft.')
    if (x && btw && secondary) {
      panels.open('Side Chat')
      const question = x.draft.trim().slice(4).trim()
      if (question && active(secondary))
        return issue(x, 'composer', 'Side Chat is running. Your question is still in the composer.')
      x.draft = ''
      paint()
      if (question) sendSide(question)
      requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.sideChat textarea')?.focus())
      return
    }
    if (x && active(x)) {
      if (
        !x.manager &&
        !x.side &&
        !x.loading &&
        !x.staging &&
        x.draft.trim() &&
        !x.photos.length &&
        !(consoles.includes(cwd))
      ) {
        x.queue ??= []
        if (x.queue.length >= 10) return issue(x, 'composer', 'Queue is full (max 10 prompts).')
        x.queue.push(x.draft.trim())
        x.draft = ''
        issue(x, 'composer')
        audit(x.id, 'queued')
        paint()
        return
      }
      return issue(x, 'composer', 'The current owner is shown above. Your draft is retained.')
    }
    if (busy || (consoles.includes(cwd) && !x?.manager))
      return issue(x, 'composer', 'The current owner is shown above. Your draft is retained.')
    if (!x || x.staging || x.loading || (!x.draft.trim() && (!x.photos.length || x.quote)))
      return issue(x, 'composer', 'Wait for loading to finish and enter a message.')
    if (enabled) allowPanels(x.id)
    const swarm = x.runtime === 'agy' && (swarmCommand?.kind === 'task' || !!x.swarmArmed)
    if (swarm && x.agyConfig?.swarm !== true)
      return issue(
        x,
        'composer',
        'Antigravity has not advertised /swarm for this session. Your draft is retained.',
      )
    if (swarm && !x.draft.trim()) return issue(x, 'composer', 'Enter a task for Antigravity Swarm.')
    issue(x, 'composer')
    issue(x, 'attachment')
    issue(x, 'owner')
    if (swarm) issue(x, 'swarm')
    const prompt = promptText(swarmCommand?.kind === 'task' ? { ...x, draft: swarmCommand.task } : x)
    if (swarm) {
      x.swarmArmed = false
      x.swarmRequest = 'running'
    }
    const entry: Entry = {
      kind: 'user',
      runtime: x.runtime || 'claude',
      text: prompt,
      at: Date.now(),
      pictures: x.photos.map(({ name, thumb, url }) => ({ name, thumb, url })),
    }
    const submission = takeSubmission(x, entry)
    x.timing = { start: performance.now() }
    x.lastEvent = Date.now()
    x.plain = []
    x.model ??= p!.model
    if (x.manager) {
      manage(false)
      audit(x.id, 'home prompt')
    }
    if (!x.manager && !x.entries.length && !x.saved)
      x.title = prompt.split('\n')[0].slice(0, 90) || 'Image attachment'
    x.status = 'running'
    visit(undefined)
    x.review = undefined
    x.info = undefined
    x.usage = undefined
    x.entries.push(entry)
    follow.current = true
    query('')
    setView('')
    paint()
    if (x.runtime === 'agy') return sendAgy(x, prompt, submission, swarm)
    if (x.agyId && x.entries.some((e) => e.runtime === 'agy')) progress(x, 'Preparing context…')
    try {
      await api.run({
        cwd,
        id: x.id,
        resume: x.saved,
        prompt,
        contextOptions: submission.contextOptions,
        imageIds: submission.photos.map((f) => f.id),
        model: x.model,
        manager: x.manager,
        effort: selectedEffort,
        thinking: capabilities?.adaptive ? x.thinking : undefined,
        ultracode: x.ultracode,
        panels: enabled,
        mode: x.manager ? 'manual' : mode,
      })
    } catch (e) {
      x.transition = undefined
      x.entries = x.entries.filter((row) => row !== entry)
      const dropped = failStart(x, audit)
      finishDraft(x, 'failed', clean(e) + (dropped ? ' Queued follow-up cancelled.' : ''))
      paint()
    }
  }
  async function stop() {
    const x = c
    if (!x || x.status !== 'running') return
    x.status = 'stopping'
    issue(x, 'owner')
    try {
      if (x.runtime === 'agy' && x.acp && x.agyId) await api.agyStop(x.agyId, x.acp)
      else if (x.runtime !== 'agy') await api.stop(x.id)
    } catch (e) {
      if (x.status === 'stopping') {
        x.status = 'running'
        issue(x, 'owner', clean(e))
      }
    }
  }
  async function settings(theme: Theme, model: string) {
    const x = c
    try {
      await api.settings(theme, model)
      if (x) {
        x.model = model
        issue(x, 'control')
      }
      setP({ ...p!, theme, model })
      setView('')
    } catch (e) {
      if (x) {
        issue(x, 'control', clean(e))
        setView('')
      } else error(clean(e))
    }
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
      if (e.type === 'panel') {
        showPanel(e)
        return
      }
      const x = cache.get(e.id)
      if (!x) return
      if (e.type === 'entry') e.entry.runtime = 'claude'
      if (e.type === 'init') x.claudeNative = true
      if (e.type === 'init' || e.type === 'end') x.transition = undefined
      receive(x, e)
      if (x.side) {
        if (e.type !== 'delta') paint()
        return
      }
      if (e.type === 'delta') return
      if (x.manager && e.type === 'approval') audit(x.id, 'search permission requested')
      if (x.manager && e.type === 'entry' && e.entry.tool === 'mcp__sessions__find')
        audit(x.id, 'lookup requested')
      if (e.type === 'init' && x.manager) localStorage.setItem('manager.saved', x.id)
      if (e.type === 'end') {
        finishDraft(x, e.status, e.error ? clean(e.error) : undefined)
        if (x.pendingRuntime) {
          const next = x.pendingRuntime
          x.pendingRuntime = undefined
          if (x.waitForSwitch) void changeRuntime(x, next)
          x.waitForSwitch = false
        }
        x.stamp = undefined
        if (x.saved)
          void api
            .stamp(x.cwd, x.id)
            .then((stamp) => {
              if (stamp && !active(x)) x.stamp = stamp
            })
            .catch(() => {})
        const queued = x.queued
        x.queued = undefined
        editMeta(x.id, { state: e.status, time: Date.now() })
        if (queued) {
          if (e.status === 'done') {
            audit(x.id, 'dispatched')
            void deliver(x, queued)
          } else {
            audit(x.id, 'queue cancelled')
            if (!x.issues?.composer)
              issue(x, 'composer', 'Follow-up cancelled because the preceding turn did not complete.')
          }
        } else if (x.queue?.length) {
          if (e.status === 'done') {
            const next = x.queue.shift()!
            audit(x.id, 'dispatched')
            void deliver(x, next)
          } else if (!x.issues?.composer) {
            issue(x, 'composer', 'Prompt queue paused because the preceding turn did not complete.')
          }
        }

        refresh()
        if (x === elected() && !x.nativeView) requestAnimationFrame(() => area.current?.focus())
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
              if (x && x.cwd === cwd) {
                x.saved = true
                if (!x.manager && !x.side) x.title = s.title
                x.stamp ??= s.time
              }
            }
            setTabs((t) =>
              t.map((tab) => {
                if (tab.cwd !== cwd || tab.manager) return tab
                const item = rows.find((r) => r.id === tab.id)
                return item ? { ...tab, title: item.title, saved: true } : tab
              }),
            )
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
      if (e.defaultPrevented) return
      if (
        c?.runtime === 'agy' &&
        !view &&
        !agy.active &&
        e.altKey &&
        !e.ctrlKey &&
        !e.shiftKey &&
        (e.code === 'KeyS' || e.key.toLowerCase() === 's')
      ) {
        e.preventDefault()
        if (!e.repeat) swarmBoard()
        return
      }
      if (agy.active && e.key === 'Escape') {
        setView('')
        return
      }
      if (e.ctrlKey && e.key === 'Tab' && visibleTabs.length) {
        e.preventDefault()
        const i = visibleTabs.findIndex((t) => t.id === c?.id)
        void go(visibleTabs[(i + (e.shiftKey ? -1 : 1) + visibleTabs.length) % visibleTabs.length])
        return
      }
      if ((e.target as HTMLElement)?.closest?.('.toolbody')) return
      if (e.key === 'Escape' && panels.menu) {
        panels.setMenu(false)
        return
      }
      if (e.key === 'Escape') {
        if (tabMenu) {
          showMenu(null)
          return
        }
        if (view) setView('')
        else if (q) query('')
        else if (c && isNative && !ownsTerminal) chatView()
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
  }, [c, c?.entries.length, c?.status, c?.approvals.length, c?.review, isNative, ownsTerminal])
  useLayoutEffect(() => {
    if (area.current) {
      area.current.style.height = 'auto'
      area.current.style.height = Math.min(136, area.current.scrollHeight) + 'px'
    }
  }, [c, typed, c?.status, panels.active, panels.width, sidebar, isNative, ownsTerminal])
  useEffect(() => {
    prune()
  }, [c, c?.entries, c?.entries.length, rev])
  useEffect(() => {
    if (!c?.saved || active(c) || readOnly) return
    const check = async () => {
      if (document.hidden || !c.saved || active(c) || c.loading) return
      const stamp = await api.stamp(c.cwd, c.id).catch(() => 0)
      if (c === elected() && !active(c) && !c.loading && stamp && c.stamp && stamp !== c.stamp) void read(c)
    }
    window.addEventListener('focus', check)
    return () => window.removeEventListener('focus', check)
  }, [c, c?.status, readOnly])
  if (!p) return null
  const fresh = c && !readOnly && !c.entries.length && !c.loading && !active(c)

  const items = list.filter((t) => !cache.get(t.id)?.side)
  if (!q)
    for (const x of cache.values())
      if (
        !x.side &&
        x.cwd === cwd &&
        !items.some((s) => s.id === x.id) &&
        (!x.saved || active(x)) &&
        (x.entries.length || active(x) || x.draft || x.photos.length || x.files.length || x.quote)
      )
        items.unshift({ id: x.id, title: x.entries.length ? x.title : 'Unsent draft', time: Date.now() })
  const toggle = (v: string) => {
    if (v === 'Effort' && c?.runtime !== 'agy') setChecking(!data.initialized)
    setView(view === v ? '' : v)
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
  const agyAutoAvailable = !!c?.agyConfig?.permission?.options.some((o) => o.value === 'auto')
  const agyPermissionLabel =
    c?.agyMode === 'auto' && !agyAutoAvailable
      ? 'Auto unavailable'
      : agyPermissionNames[c?.agyMode ?? 'default']
  const composer = c && (
    <>
      {!!c.queue?.length && (
        <div className="queueBar" aria-label="Queued prompts">
          <div className="queueHead">
            <b>Queued ({c.queue.length})</b>
            <span className="spacer" />
            {!active(c) && (
              <button
                type="button"
                onClick={() => {
                  const next = c.queue?.shift()
                  if (!next) return
                  c.draft = next
                  paint()
                  void send()
                }}
              >
                Run next
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                c.queue = []
                paint()
              }}
            >
              Clear
            </button>
          </div>
          <ul>
            {c.queue.map((item, idx) => (
              <li key={idx + ':' + item.slice(0, 24)}>
                <small>{idx + 1}.</small>
                <span className="truncate" title={item}>
                  {item}
                </span>
                <button
                  type="button"
                  title="Edit queued prompt"
                  onClick={() => {
                    c.queue?.splice(idx, 1)
                    c.draft = c.draft ? c.draft + '\n' + item : item
                    paint()
                    area.current?.focus()
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="icon"
                  title="Remove queued prompt"
                  aria-label="Remove queued prompt"
                  onClick={() => {
                    c.queue?.splice(idx, 1)
                    paint()
                  }}
                >
                  <X />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div
        className="compose"
        style={
          c.runtime === 'agy' && agyPet.value.enabled && agyPet.value.skin
            ? { marginTop: Math.max(42, agyPet.value.size - 8) }
            : undefined
        }
      >
        {c.runtime === 'agy' ? (
          <AgyPet
            key={c.id}
            chat={c}
            prefs={agyPet.value}
            motion={!low && visible && view !== 'Settings' && !(panels.wide && panels.active)}
            board={swarmBoard}
          />
        ) : (
          showClawd && <Clawd key={c.id} chat={c} onAvailable={setClawdAvailable} />
        )}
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
        <Chips chat={c} paint={paint} />
        <textarea
          ref={area}
          autoFocus
          aria-label="Prompt"
          rows={1}
          value={c.draft}
          placeholder={
            c.runtime === 'agy'
              ? 'Message Antigravity…'
              : c.manager
                ? 'Ask Manager Clawd…'
                : fresh
                  ? 'Ask Claude to build, fix, or explore…'
                  : 'Message Claude Code…'
          }
          onChange={(e) => {
            c.draft = e.target.value
            dismiss(false)
            highlightRow(0)
            paint()
          }}
          onKeyDown={(e) => {
            if (!btw && suggestionsForSlash.length && !e.nativeEvent.isComposing && !e.shiftKey) {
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
          {c.runtime !== 'agy' && (
            <button className="icon" title="Commands and skills" onClick={() => toggle('Commands')}>
              <Slash />
            </button>
          )}
          <span className="spacer" />
          {!c.manager && (
            <RuntimeSelector
              runtime={c.runtime || 'claude'}
              disabled={c.loading}
              select={(runtime) => {
                if (runtime !== (c.runtime || 'claude')) void changeRuntime(c, runtime)
              }}
            />
          )}
          <button
            data-trigger
            data-model-trigger
            aria-expanded={view === 'Model'}
            title="Model"
            aria-label={'Model · ' + (c.runtime === 'agy' ? c.agyModel || 'Native default' : availableModel)}
            disabled={c.runtime === 'agy' && (active(c) || c.loading)}
            onClick={() => toggle('Model')}
          >
            <ModelMark value={c.runtime === 'agy' ? c.agyModel || '' : availableModel} />
            <span className="truncate" title={c.runtime === 'agy' ? c.agyModel : availableModel}>
              {c.runtime === 'agy'
                ? c.agyConfig?.model?.options.find((o) => o.value === c.agyModel)?.name ||
                  c.agyModel ||
                  'Model'
                : shortModel}
            </span>
            <ChevronDown />
          </button>
          <button
            data-trigger
            data-effort-trigger
            title={c.runtime === 'agy' ? 'Effort' : 'Effort and Ultracode'}
            aria-expanded={checkEffort}
            className={c.runtime !== 'agy' && c.ultracode ? 'ultra' : ''}
            disabled={c.runtime === 'agy' && (active(c) || c.loading)}
            onClick={() => toggle('Effort')}
          >
            {c.runtime !== 'agy' && c.ultracode ? <Zap /> : <Gauge />}
            {c.runtime === 'agy'
              ? c.agyConfig?.effort?.options.find((o) => o.value === c.agyEffort)?.name || 'Effort'
              : selectedEffort || 'Effort'}
            {c.runtime !== 'agy' && c.ultracode ? ' · Ultra' : ''}
            {c.runtime === 'agy' && (c.swarmArmed || c.swarmRequest === 'running') && (
              <span className="agy-swarm-indicator">{c.swarmArmed ? 'Swarm armed' : 'Swarm request'}</span>
            )}
            <ChevronDown />
          </button>
          {active(c) && !btw && !(c.draft.trim() && !c.manager && !c.side && !c.photos.length) ? (
            <button className="send" title="Stop turn (Esc)" onClick={stop}>
              <Square fill="currentColor" />
            </button>
          ) : active(c) && !btw ? (
            <>
              <button className="send" title="Queue prompt (Enter)" onClick={send}>
                <ArrowUp />
              </button>
              <button className="send" title="Stop turn (Esc)" onClick={stop}>
                <Square fill="currentColor" />
              </button>
            </>
          ) : (
            <button
              className="send"
              title="Send (Enter)"
              disabled={
                (!btw && (!!busy || (!c.manager && consoles.includes(cwd)))) ||
                !!c.staging ||
                (!c.draft.trim() && (!c.photos.length || !!c.quote)) ||
                c.loading ||
                (c.runtime !== 'agy' && !!info?.error)
              }
              onClick={send}
            >
              <ArrowUp />
            </button>
          )}
        </footer>
      </div>
      {(c.issues?.composer || c.issues?.attachment || c.issues?.control) && (
        <div className="composerIssue" role="alert">
          {(['composer', 'attachment', 'control'] as const).map(
            (key) => c.issues?.[key] && <p key={key}>{c.issues[key]}</p>,
          )}
          <button
            className="icon"
            aria-label="Dismiss composer messages"
            onClick={() => {
              issue(c, 'composer')
              issue(c, 'attachment')
              issue(c, 'control')
            }}
          >
            <X />
          </button>
        </div>
      )}
      <div className="composerMeta">
        {c.runtime === 'agy' ? (
          <button
            className={c.agyMode === 'full-access' ? 'dangerMode' : ''}
            data-trigger
            title="Antigravity permission mode"
            aria-expanded={view === 'Permissions'}
            disabled={active(c) || c.loading}
            onClick={() => toggle('Permissions')}
          >
            <ShieldCheck />
            {agyPermissionLabel}
            <ChevronDown />
          </button>
        ) : (
          <button
            className={label === 'bypassPermissions' ? 'dangerMode' : ''}
            data-trigger
            title="Permission mode"
            aria-expanded={view === 'Permissions'}
            disabled={active(c) || c.manager}
            onClick={() => toggle('Permissions')}
          >
            <ShieldCheck />
            {modeNames[label as Run['mode']] || label}
            <ChevronDown />
          </button>
        )}
        {!c.manager && (
          <button title="Preview next message context" onClick={() => panels.open('Context')}>
            Context
          </button>
        )}
        {!c.manager && (
          <button
            className="linkStatus"
            title="Memory · Recent updates go to the selected provider on submit. Estimate is for the last transfer."
            onClick={() => panels.open('Memory')}
          >
            {c.transition ||
              'Memory' +
                (c.sharing ? ' · shared' : '') +
                (c.contextSize ? ' · ~' + c.contextSize + ' last' : '')}
          </button>
        )}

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
          {view === 'Model' &&
            (c.runtime === 'agy' ? (
              <Models
                data={{
                  model: c.agyModel || '',
                  commands: [],
                  models: c.agyConfig?.model?.options.map((o) => ({ id: o.value, name: o.name })) || [],
                  note: c.agyConfig?.model ? '' : 'No model list was returned by Antigravity.',
                }}
                model={c.agyModel || ''}
                allowCustom={false}
                pick={(id) => changeRuntime(c, 'agy', id)}
              />
            ) : (
              <Models data={data} model={c.model ?? p.model} pick={(id) => settings(p.theme, id)} />
            ))}
          {view === 'Permissions' && c.runtime === 'agy' && (
            <>
              <p>Antigravity · This conversation</p>
              {(['default', 'auto', 'full-access'] as const).map((permission) => (
                <button
                  key={permission}
                  className="option"
                  disabled={permission === 'auto' && !agyAutoAvailable}
                  aria-pressed={
                    (c.agyMode ?? 'default') === permission && (permission !== 'auto' || agyAutoAvailable)
                  }
                  onClick={() => void changeRuntime(c, 'agy', undefined, undefined, permission)}
                >
                  <b>
                    {agyPermissionNames[permission]}
                    {(c.agyMode ?? 'default') === permission &&
                      (permission !== 'auto' || agyAutoAvailable) && <Check />}
                  </b>
                  <small>
                    {permission === 'default'
                      ? 'Antigravity asks for approval when its rules require it.'
                      : permission === 'full-access'
                        ? 'Antigravity auto-approves tool requests. Use only in projects you trust.'
                        : agyAutoAvailable
                          ? 'Use Antigravity’s native Auto mode.'
                          : 'Unavailable in this Antigravity session. Auto requires an OS terminal sandbox and native rollout.'}
                  </small>
                </button>
              ))}
            </>
          )}
          {view === 'Permissions' && c.runtime !== 'agy' && (
            <>
              <p>Applies to your next turn. Existing rules and hooks still apply.</p>
              {Object.entries(modeNames)
                .filter(([k]) => k !== 'manual')
                .map(([k, v], i) => (
                  <button
                    key={k}
                    className="option"
                    onClick={() => {
                      c.mode = k as Run['mode']
                      setMode(c.mode)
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
                          'Explore and plan before making changes.',
                          'Let Claude Code approve supported file edits automatically.',
                          'Automatically decline operations that would require approval.',
                          'Run commands, edit files and control panels without normal prompts. Use trusted projects only.',
                          'Claude Code classifies tool requests. May incur additional usage.',
                        ][i]
                      }
                    </small>
                  </button>
                ))}
            </>
          )}
          {view === 'Effort' && c.runtime === 'agy' && (
            <>
              <EffortSlider
                steps={c.agyConfig?.effort?.options || []}
                value={c.agyEffort || c.agyConfig?.effort?.currentValue || ''}
                disabled={c.loading}
                fallback="Antigravity did not report adjustable effort for this model."
                apply={(effort) => {
                  if (effort !== c.agyEffort) void changeRuntime(c, 'agy', undefined, effort)
                }}
              />
              <SwarmSwitch
                chat={c}
                toggle={() => {
                  c.swarmArmed = !c.swarmArmed
                  paint()
                }}
              />
            </>
          )}
          {view === 'Effort' && c.runtime !== 'agy' && (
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
                if (!c.manager) {
                  if (effort) localStorage.setItem(effortKey, effort)
                  else localStorage.removeItem(effortKey)
                }
                paint()
              }}
            />
          )}
        </section>
      )}
    </>
  )
  return (
    <Motion.Provider
      value={animate && !low && visible && view !== 'Settings' && !(panels.wide && panels.active)}
    >
      <div
        className={'app ' + p.theme + (low ? ' economical' : '')}
        onPaste={(e) => {
          if (agy.active) return
          if (!c || readOnly || view || !e.clipboardData.files.length) return
          e.preventDefault()
          if (active(c)) {
            issue(c, 'attachment', 'Wait for the turn to finish before attaching images.')
            return
          }
          void add(Array.from(e.clipboardData.files))
        }}
        onDragOver={(e) => {
          e.preventDefault()
          if (agy.active) return
          if (c && !readOnly && !view && !active(c) && e.dataTransfer.types.includes('Files')) setDrag(true)
        }}
        onDragLeave={(e) => {
          if (!e.relatedTarget) setDrag(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          if (agy.active) return
          setDrag(false)
          if (!e.dataTransfer.files.length) return
          if (c && !readOnly && !view && !active(c)) void add(Array.from(e.dataTransfer.files))
          else if (c) issue(c, 'owner', 'Open the Chat composer to add images.')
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
              {cwd ? 'New Claude Code' : 'Open project'}
              <kbd>Ctrl N</kbd>
            </button>
            {agy.sidebar}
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
            {cwd && (
              <button className={'row managerButton ' + (c?.manager ? 'selected' : '')} onClick={home}>
                <Layers />
                Manager Clawd
              </button>
            )}
            <div className="caption">
              Projects
              {cwd && (
                <button
                  className="icon"
                  title="Refresh sessions"
                  onClick={() => {
                    if (c?.saved && !active(c) && !readOnly) void read(c)
                    refresh()
                  }}
                >
                  <RefreshCw className={searching ? 'spin' : ''} />
                </button>
              )}
              <button className="icon" title="Open project" onClick={() => project()}>
                <FolderPlus />
              </button>
            </div>

            <Projects
              remove={removeSession}
              roots={p.roots}
              cwd={cwd}
              cache={cache}
              current={c}
              go={go}
              create={create}
              rev={rev}
              low={low}
              items={items}
              limit={limit}
              more={limit < list.length ? () => setLimit(limit + 60) : undefined}
              loading={searching}
              paint={paint}
            />

            <footer>
              <button className="row" onClick={() => toggle('Settings')}>
                <Settings2 />
                Settings<kbd>Ctrl ,</kbd>
              </button>
              <button className="row connected" onClick={() => toggle('Claude Code')}>
                <i className={'dot ' + (!info?.version ? 'ask' : '')} />
                Claude Code
                <small>
                  {info?.version || 'Check'}
                  {upgrade ? ' ↑' : ''}
                </small>
              </button>
            </footer>
          </aside>
        )}
        {agy.body}
        <main
          data-runtime={c?.runtime || 'claude'}
          style={agy.active ? { display: 'none' } : undefined}
          inert={view === 'Settings' || view === 'Usage Center' || agy.active}
        >
          <header className="bar">
            {!sidebar && (
              <button className="icon" title="Show sidebar" onClick={() => side(true)}>
                <PanelLeft />
              </button>
            )}
            <button
              className="icon"
              title={cwd ? basename(cwd) : 'Workspace'}
              aria-label="Projects"
              onClick={() => toggle('Projects')}
            >
              <Folder />
            </button>
            {c && (
              <Tabs
                context={async (t, x, y) => {
                  if (t.id !== c.id) await go(t)
                  showMenu({ id: t.id, x: Math.min(x, window.innerWidth - 230), y })
                }}
                current={c}
                cache={cache}
                paint={paint}
                tabs={visibleTabs}
                change={setTabs}
                go={go}
                close={closeTab}
                create={start}
              />
            )}
            {c && tabMenu?.id === c.id && (
              <div
                className="tabMenu viewMenu"
                style={{ left: tabMenu.x, top: tabMenu.y }}
                onClick={() => showMenu(null)}
              >
                <button
                  aria-pressed={!isNative && !(c.manager && dashboard)}
                  onClick={() => {
                    if (c.manager) manage(false)
                    else chatView()
                  }}
                >
                  Chat
                </button>
                {!c.manager ? (
                  <button
                    aria-pressed={isNative}
                    title={
                      c?.runtime === 'agy'
                        ? 'Open native Antigravity · terminal changes stay native'
                        : 'Open native Claude Code'
                    }
                    onClick={terminal}
                  >
                    Native CLI
                  </button>
                ) : (
                  <button aria-pressed={dashboard} onClick={() => manage(true)}>
                    Sessions
                  </button>
                )}
                {c.saved && !c.manager && (
                  <button
                    className="deleteSession"
                    disabled={active(c) || ownsTerminal}
                    onClick={() => void removeSession(c.id)}
                  >
                    <Trash2 />
                    Delete session
                  </button>
                )}
              </div>
            )}
            {c?.saved && (
              <button
                disabled={!!busy || readOnly}
                title="Rename session"
                className="icon"
                onClick={() => toggle('Rename session')}
              >
                <Pencil />
              </button>
            )}
            {!c && <div className="spacer" />}
            {cwd && (
              <>
                <PanelButtons panels={panels} count={git?.changes.length || 0} refresh={refresh} />
              </>
            )}
          </header>
          <div className="body">
            <div className={'conversation ' + (!cwd ? 'welcome' : '')}>
              {c && (
                <>
                  {c.manager && dashboard && (
                    <Manager
                      roots={p.roots}
                      cwd={cwd}
                      cache={cache}
                      current={c}
                      go={go}
                      create={create}
                      rev={rev}
                      low={low}
                      paint={paint}
                      dispatch={dispatch}
                      native={native.map((n) => n.chat.id)}
                      attach={(s) => draft(c.draft + '\n' + s + '\n')}
                    />
                  )}
                </>
              )}
              {c && (
                <div className="runtimeNotice sessionOwner">
                  <strong>
                    {runtimeName(inputOwner ? inputOwner.runtime : c.runtime)} ·{' '}
                    {terminalOwner ? 'Native CLI' : 'Chat'}
                  </strong>
                  <span role="status">
                    {terminalOwner
                      ? terminalOwner.chat.nativeEnding
                        ? 'Releasing session'
                        : terminalOwner.chat.nativeInput
                          ? 'Native CLI owns input'
                          : 'Starting Native CLI'
                      : inputOwner
                        ? chatOwnerState(inputOwner)
                        : c.loading
                          ? 'Loading conversation'
                          : c.issues?.owner
                            ? 'Chat available'
                            : 'Chat ready to send'}
                    {inputOwner && inputOwner !== c
                      ? ' · Another conversation owns this workspace'
                      : readOnly && !terminalVisible
                        ? isNative
                          ? ' · Native view is read-only'
                          : ' · Chat is read-only'
                        : ''}
                  </span>
                  {inputOwner && inputOwner !== c ? (
                    <button
                      onClick={() => {
                        inputOwner.nativeView = !!terminalOwner
                        select(inputOwner)
                      }}
                    >
                      View owner
                    </button>
                  ) : ownsTerminal && !isNative ? (
                    <button onClick={terminal}>Return to Native CLI</button>
                  ) : isNative && !ownsTerminal ? (
                    <>
                      <button onClick={chatView}>
                        {waitingForApproval(c) ? 'Review in Chat' : 'Back to Chat'}
                      </button>
                      {active(c) ? (
                        <button disabled={c.status === 'stopping'} onClick={() => void stop()}>
                          Stop {runtimeName(c.runtime)}
                        </button>
                      ) : (
                        !c.loading && <button onClick={terminal}>Start interactive CLI</button>
                      )}
                    </>
                  ) : null}
                  {c.issues?.owner && (
                    <div className="ownerIssue" role="alert">
                      {c.issues.owner}
                      <button onClick={() => issue(c, 'owner')}>Dismiss</button>
                    </div>
                  )}
                </div>
              )}
              {native.map((n) => (
                <Suspense key={n.chat.id} fallback={null}>
                  <NativeView
                    cwd={n.chat.cwd}
                    native={n.launch}
                    command={n.command}
                    swarmBoardRequest={n.chat.swarmBoardRequest}
                    visible={!agy.active && n.chat === c && isNative}
                    onChat={chatView}
                    onInputReady={() => {
                      n.chat.nativeInput = true
                      paint()
                    }}
                    onClose={() => {}}
                    onExit={(code, msg) => void exited(n.chat, code, msg)}
                  />
                </Suspense>
              ))}
              {terminalVisible ? null : c?.manager && dashboard ? (
                <div className="dock">
                  {c.approvals[0] && <Approve a={c.approvals[0]} id={c.id} key={c.approvals[0].requestId} />}
                  {composer}
                </div>
              ) : !cwd ? (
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
                      <h1>{c.manager ? 'Manager Clawd' : 'What are we building?'}</h1>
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
                    <div className="reader">
                      <div
                        className="messages"
                        ref={scroll}
                        onScroll={(e) => {
                          const s = e.currentTarget
                          follow.current = s.scrollHeight - s.scrollTop - s.clientHeight < 72
                          c.scroll = follow.current ? undefined : s.scrollTop
                        }}
                      >
                        <div className="inner">
                          {c.more && (
                            <button disabled={c.loading} onClick={() => read(c, true)}>
                              <History />
                              Load earlier messages
                            </button>
                          )}
                          {c.loading && !c.transition && <small>Loading history…</small>}
                          {!readOnly && (
                            <ReplySelection
                              key={c.id}
                              attach={(q) => {
                                c.quote = q
                                paint()
                                area.current?.focus()
                              }}
                            />
                          )}
                          <Messages
                            status={c.status}
                            agents={c.agents}
                            rows={c.entries}
                            running={
                              active(c) && !c.approvals.length && !c.waiting && c.status !== 'stopping'
                            }
                            superMode={c.confirmedUltra}
                            count={c.entries.length}
                            cwd={cwd}
                            session={c.id}
                            zoom={zoom}
                          />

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
                                data-file={
                                  c.review.changes.length === 1 ? c.review.changes[0].path : undefined
                                }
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
                      <Navigator chat={c} scroll={scroll} />
                    </div>
                    {!ownsTerminal && (
                      <div
                        className="dock"
                        style={isNative ? { display: 'none' } : undefined}
                        inert={isNative}
                      >
                        {c.approvals[0] && (
                          <Approve a={c.approvals[0]} id={c.id} key={c.approvals[0].requestId} />
                        )}
                        {c.pendingRuntime && (
                          <div className="switchBox">
                            {c.waitForSwitch ? 'Switch scheduled' : 'Switch after this turn?'}
                            {!c.waitForSwitch && (
                              <button
                                onClick={() => {
                                  c.waitForSwitch = true
                                  paint()
                                }}
                              >
                                Wait
                              </button>
                            )}
                            <button
                              onClick={() => {
                                c.waitForSwitch = true
                                stop()
                              }}
                            >
                              Stop and switch
                            </button>
                            <button
                              onClick={() => {
                                c.pendingRuntime = undefined
                                c.waitForSwitch = false
                                paint()
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                        {c.agyPermission && (
                          <div className="switchBox">
                            <pre>{c.agyPermission.text}</pre>
                            <button onClick={() => respondAgy(c, false)}>Deny</button>
                            <button onClick={() => respondAgy(c, true)}>Allow once</button>
                            {c.issues?.approval && (
                              <p className="ownerIssue" role="alert">
                                {c.issues.approval}
                              </p>
                            )}
                          </div>
                        )}
                        {composer}
                      </div>
                    )}
                  </>
                )
              )}
            </div>
            {cwd && (
              <Panel
                access={enabled}
                toggleAccess={
                  !enabled && (!c || c.manager || c.runtime === 'agy' || readOnly || mode === 'plan')
                    ? undefined
                    : toggleAccess
                }
                swarm={
                  c?.runtime === 'agy' && (
                    <SwarmPanel
                      chat={c}
                      blocked={boardBlock}
                      open={swarmBoard}
                      stop={c.swarmRequest === 'running' && active(c) ? stop : undefined}
                    />
                  )
                }
                sideChat={
                  secondary && (
                    <section className="sideChat" key={secondary.id}>
                      <small>Read-only · No tools</small>
                      <div ref={sideLog} className="sideLog">
                        {!secondary.entries.length && (
                          <p>Ask a question without interrupting the main task.</p>
                        )}
                        <Messages
                          rows={secondary.entries}
                          status={secondary.status}
                          running={active(secondary)}
                          count={secondary.entries.length}
                          cwd={cwd}
                          session={secondary.id}
                          zoom={zoom}
                        />
                        {active(secondary) && <Progress chat={secondary} />}
                      </div>
                      <label>
                        <input
                          type="checkbox"
                          checked={!!secondary.includeContext}
                          onChange={(e) => {
                            secondary.includeContext = e.target.checked
                            paint()
                          }}
                        />{' '}
                        Include recent main messages once (up to 4,000 characters)
                      </label>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault()
                          if (!active(secondary)) {
                            const text = secondary.draft
                            secondary.draft = ''
                            sendSide(text)
                            paint()
                          }
                        }}
                      >
                        <textarea
                          aria-label="Side question"
                          placeholder="Ask a side question…"
                          value={secondary.draft}
                          onChange={(e) => {
                            secondary.draft = e.target.value
                            paint()
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                              e.preventDefault()
                              if (active(secondary)) error('Side Chat is running. Draft preserved.')
                              else e.currentTarget.form?.requestSubmit()
                            }
                          }}
                        />
                        {active(secondary) ? (
                          <button
                            key="stop"
                            type="button"
                            title="Stop Side Chat"
                            onClick={() => {
                              secondary.status = 'stopping'
                              paint()
                              void api.stop(secondary.id)
                            }}
                          >
                            <Square />
                          </button>
                        ) : (
                          <button
                            key="send"
                            className="send"
                            title="Send side question"
                            disabled={!secondary.draft.trim()}
                          >
                            <ArrowUp />
                          </button>
                        )}
                      </form>
                    </section>
                  )
                }
                git={git}
                panels={panels}
                cwd={cwd}
                chat={c}
                contextChanged={paint}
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
                    visible={panels.active?.kind === 'Review'}
                    key={cwd}
                    cwd={cwd}
                    turn={c?.review}
                    git={git}
                    rev={rev}
                    command={panels.tabs.find((t) => t.kind === 'Review' && t.cwd === cwd)?.command}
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
            {enabled && (
              <button className="panelAccess" title="Revoke panel access" onClick={toggleAccess}>
                <Globe />
                {ownsTerminal || mode === 'plan' ? 'Panel access paused ×' : 'Panel control on ×'}
              </button>
            )}
            <div className="spacer" />
            {c && c.runtime !== 'agy' && (
              <Context
                key={c.id + String(view === 'Context')}
                usage={c.windowUsage}
                compact={c.compact}
                stale={active(c)}
                toggle={() => toggle('Context')}
                open={view === 'Context'}
                canCompact={
                  !!c.saved &&
                  !readOnly &&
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
            <span className="statusModel truncate" title={c?.runtime === 'agy' ? c.agyModel : availableModel}>
              {c?.runtime === 'agy'
                ? c.agyConfig?.model?.options.find((o) => o.value === c.agyModel)?.name ||
                  c.agyModel ||
                  'Model'
                : shortModel}
            </span>
            <ProviderIndicator
              key={c?.runtime || 'claude'}
              runtime={c?.runtime || 'claude'}
              view={provider}
              model={
                c?.runtime === 'agy'
                  ? c.agyConfig?.model?.options.find((o) => o.value === c.agyModel)?.name || c.agyModel || ''
                  : availableModel
              }
              usage={c?.usage}
              total={c?.total}
              openCenter={() => setView('Usage Center')}
            />
          </footer>
        </main>
        {(view === 'Settings' || view === 'Usage Center') && (
          <Settings
            provider={provider}
            agyPet={agyPet}
            initialPage={view === 'Usage Center' ? 'Usage Center' : 'General'}
            prefs={p}
            c={c}
            version={info?.version}
            gateway={data.gateway || info?.gateway}
            permission={c?.runtime === 'agy' ? agyPermissionLabel : modeNames[label as Run['mode']] || label}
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
