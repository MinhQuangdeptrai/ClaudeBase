import { ContextInspector } from './ContextInspector'
import { MemoryPanel } from './MemoryPanel'
import { NotebookText } from 'lucide-react'
import { AgentPanel } from './AgentPanel'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  FolderOpen,
  Globe,
  House,
  MessageSquare,
  MousePointer2,
  Workflow,
  GitCompare,
  Maximize2,
  Minimize2,
  PanelRight,
  Plus,
  RefreshCw,
  Terminal,
  X,
} from 'lucide-react'
import { FileView } from './FileView'
import '@xterm/xterm/css/xterm.css'
import './terminal.css'
const TerminalView = lazy(async () => ({ default: (await import('./TerminalView')).TerminalView }))
import type { BrowserState } from './api'

const icons = {
  Files: FolderOpen,
  Browser: Globe,
  Terminal: Terminal,
  Review: GitCompare,
  'Side Chat': MessageSquare,
  Memory: NotebookText,
  Context: NotebookText,
  'Sub-agents': Workflow,
  'Swarm Board': Workflow,
}
type Kind = keyof typeof icons
interface Tab {
  id: string
  kind: Kind
  cwd: string
  command?: string
  parked?: boolean
  request?: number
}
export function usePanels(cwd: string, roots: string[]) {
  const [tabs, setTabs] = useState<Tab[]>([])
  const [current, setCurrent] = useState('')
  const [menu, setMenu] = useState(false)
  const [wide, max] = useState(false)
  const [width, size] = useState(465)
  const active = tabs.find((t) => t.id === current)
  function choose(id: string) {
    setCurrent(id)
    setMenu(false)
  }
  function open(kind: Kind, command?: string) {
    const old = tabs.find((t) => t.kind === kind && (kind === 'Browser' || t.cwd === cwd))
    const tab: Tab = old
      ? {
          ...old,
          parked: false,
          command: command ?? old.command,
          request: command ? Date.now() : old.request,
        }
      : { id: crypto.randomUUID(), kind, cwd, command, request: command ? Date.now() : undefined }
    setTabs((l) => (old ? l.map((t) => (t.id === old.id ? tab : t)) : [...l, tab]))
    choose(tab.id)
  }
  function close(tab: Tab, park = false) {
    const rest = park
      ? tabs.map((t) => (t.id === tab.id ? { ...t, parked: true } : t))
      : tabs.filter((t) => t.id !== tab.id)
    if (active?.id === tab.id)
      choose(rest.filter((t) => !t.parked && (t.kind === 'Browser' || t.cwd === cwd)).at(-1)?.id || '')
    setTabs(rest)
  }
  function move(from: string, to: string) {
    const next = tabs.slice(),
      i = next.findIndex((t) => t.id === from),
      j = next.findIndex((t) => t.id === to)
    if (i < 0 || j < 0 || i === j) return
    next.splice(j, 0, next.splice(i, 1)[0])
    setTabs(next)
  }
  const visibleTabs = tabs.filter((t) => !t.parked && (t.kind === 'Browser' || t.cwd === cwd))
  useEffect(() => {
    if (active && active.cwd !== cwd && active.kind !== 'Browser') choose('')
    setTabs((l) => l.filter((t) => (t.kind === 'Browser' ? !!roots.length : roots.includes(t.cwd))))
    setMenu(false)
  }, [cwd, roots])
  function toggle() {
    if (active) choose('')
    else if (visibleTabs.length) choose(visibleTabs.at(-1)!.id)
    else open('Files')
  }
  return {
    active,
    tabs,
    visibleTabs,
    choose,
    close,
    move,
    open,
    menu,
    setMenu,
    toggle,
    wide,
    max,
    width,
    size,
  }
}
type Panels = ReturnType<typeof usePanels>
export function PanelButtons({
  panels: p,
  count,
  refresh,
}: {
  panels: Panels
  count: number
  refresh: () => void
}) {
  return (
    <div className="panelButtons">
      <button
        className={'changes ' + (p.active?.kind === 'Review' ? 'selected' : '')}
        title="View changes"
        onClick={() => {
          if (p.active?.kind === 'Review') p.choose('')
          else {
            p.open('Review')
            refresh()
          }
        }}
      >
        <GitCompare />
        Review{count > 0 && <em>{count}</em>}
      </button>
      <button className={'icon ' + (p.active ? 'selected' : '')} title="Toggle side panel" onClick={p.toggle}>
        <PanelRight />
      </button>
      <button className="openpanel" title="Open in panel" onClick={() => p.setMenu(!p.menu)}>
        Panels
        <ChevronDown />
      </button>
    </div>
  )
}
function WebPanel({ visible, tab, control }: { visible: boolean; tab: Tab; control?: ReactNode }) {
  const [state, set] = useState<BrowserState>({ url: '', back: false, forward: false, loading: false })
  const [address, edit] = useState('')
  const [invalid, warn] = useState('')
  const host = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const off = window.base.onBrowser((s) => {
      set(s)
      if (document.activeElement !== input.current) edit(s.url)
    })
    return () => {
      off()
      void window.base.browser('close')
    }
  }, [])
  useEffect(() => {
    if (tab.command) {
      edit(tab.command)
      go(tab.command)
    }
  }, [tab.request])
  useLayoutEffect(() => {
    if (!visible || invalid) {
      void window.base.browserBounds(null)
      return
    }
    const el = host.current!
    function layout() {
      const { x, y, width, height } = el.getBoundingClientRect()
      void window.base.browserBounds({ x, y, width, height })
    }
    const ob = new ResizeObserver(layout)
    ob.observe(el)
    layout()
    window.addEventListener('resize', layout)
    return () => {
      ob.disconnect()
      window.removeEventListener('resize', layout)
      void window.base.browserBounds(null)
    }
  }, [visible, invalid])
  function go(value: string) {
    input.current?.blur()
    warn('')
    void window.base
      .browser('go', value)
      .catch(() => warn('Enter a valid HTTPS address or a local HTTP address.'))
  }
  function home() {
    warn('')
    edit('')
    void window.base.browser('close')
    input.current?.focus()
  }
  function navigate(action: 'back' | 'forward' | 'stop' | 'reload') {
    warn('')
    void window.base.browser(action)
  }
  return (
    <>
      <form
        className="webbar"
        onSubmit={(e) => {
          e.preventDefault()
          go(address)
        }}
      >
        <button
          type="button"
          className="icon"
          title="Back"
          disabled={!state.back}
          onClick={() => navigate('back')}
        >
          <ArrowLeft />
        </button>
        <button
          type="button"
          className="icon"
          title="Forward"
          disabled={!state.forward}
          onClick={() => navigate('forward')}
        >
          <ArrowRight />
        </button>
        <button
          type="button"
          className="icon"
          title={state.loading ? 'Stop' : 'Reload'}
          disabled={!state.url && !state.loading}
          onClick={() => navigate(state.loading ? 'stop' : 'reload')}
        >
          {state.loading ? <X /> : <RefreshCw />}
        </button>
        {control}
        <button type="button" className="icon" title="Browser home" onClick={home}>
          <House />
        </button>
        <input
          ref={input}
          aria-label="Website address"
          placeholder="https:// or localhost:port"
          spellCheck={false}
          value={address}
          onChange={(e) => {
            warn('')
            edit(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              warn('')
              edit(state.url)
              e.currentTarget.blur()
            }
          }}
          onFocus={(e) => e.target.select()}
        />
        <button className="icon" title="Go">
          <ArrowUpRight />
        </button>
      </form>
      {state.popup && (
        <div className="popupNotice">
          <span className="truncate" title={state.popup}>
            Blocked new window · {new URL(state.popup).host}
          </span>
          <button onClick={() => go(state.popup!)}>Open here</button>
          <button className="icon" title="Dismiss" onClick={() => window.base.browser('dismiss')}>
            <X />
          </button>
        </div>
      )}
      <div ref={host} className="webhost" aria-busy={state.loading}>
        {invalid || state.error ? (
          <div role="alert">
            <Globe />
            <h3>{invalid ? 'Check the address' : 'Could not load this page'}</h3>
            <p>{invalid || state.error}</p>
            {!invalid && <p>Check the address and make sure the server is running.</p>}
            <div>
              {!invalid && <button onClick={() => go(state.url)}>Retry</button>}
              <button
                onClick={() => {
                  warn('')
                  input.current?.focus()
                }}
              >
                Edit address
              </button>
            </div>
          </div>
        ) : state.loading ? (
          <div role="status">Loading…</div>
        ) : (
          !state.url && (
            <div>
              <Globe />
              <h3>Preview a website</h3>
              <p>Enter an HTTPS address or open a local development server.</p>
              <div>
                {[3000, 5173, 8080].map((port) => (
                  <button
                    key={port}
                    onClick={() => {
                      const target = 'localhost:' + port
                      edit(target)
                      go(target)
                    }}
                  >
                    localhost:{port}
                  </button>
                ))}
              </div>
            </div>
          )
        )}
      </div>
      {state.url && (
        <div className="webstatus">
          <span className="truncate">
            {state.loading ? 'Loading…' : state.error ? 'Load failed' : state.title || state.url}
          </span>
          <span>{state.status ? 'HTTP ' + state.status : 'Isolated'}</span>
        </div>
      )}
    </>
  )
}
export function Panel({
  access,
  toggleAccess,
  chat,
  contextChanged,
  panels: p,
  cwd,
  blocked,
  git,
  review,
  sideChat,
  swarm,
  attach,
  refresh,
}: {
  access: boolean
  toggleAccess?: () => void
  chat?: import('./state').Chat
  contextChanged: () => void
  panels: Panels
  cwd: string
  blocked: boolean
  git?: import('./shared').Git
  sideChat: ReactNode
  swarm?: ReactNode
  review: ReactNode
  attach: (name: string) => void
  refresh: () => void
}) {
  const { active, wide } = p
  const [resizing, resize] = useState(false)
  const down = useRef<{ x: number; from: string; pointer: number }>(undefined)
  const [closing, confirm] = useState<Tab>()
  const el = useRef<HTMLDivElement>(null)
  const confirmClose = (t: Tab) => {
    if (t.kind === 'Terminal') confirm(t)
    else p.close(t)
  }
  useEffect(() => {
    confirm(undefined)
    el.current?.querySelector('.paneltab.selected')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [active?.id, cwd])
  return (
    <>
      <section
        ref={el}
        className={'toolpanel ' + (wide ? 'maximized' : '')}
        style={{ display: active ? 'flex' : 'none', width: wide ? '100%' : p.width }}
      >
        {!wide && (
          <div
            className="split"
            title="Resize panel"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              resize(true)
            }}
            onLostPointerCapture={() => resize(false)}
            onPointerMove={(e) => {
              if (resizing)
                p.size(
                  Math.max(
                    320,
                    Math.min(window.innerWidth - e.clientX, el.current!.parentElement!.clientWidth - 300),
                  ),
                )
            }}
          />
        )}
        <header className="panelbar">
          <div role="tablist" aria-label="Workspace panels">
            {p.visibleTabs.map((t) => {
              const Icon = icons[t.kind]
              return (
                <div
                  className={'paneltab ' + (active === t ? 'selected' : '')}
                  key={t.id}
                  data-tab={t.id}
                  onAuxClick={(e) => {
                    if (e.button === 1) {
                      e.preventDefault()
                      confirmClose(t)
                    }
                  }}
                >
                  <button
                    role="tab"
                    aria-selected={active === t}
                    key={t.id}
                    title={t.kind}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return
                      down.current = { x: e.clientX, from: t.id, pointer: e.pointerId }
                      e.currentTarget.setPointerCapture(e.pointerId)
                    }}
                    onPointerCancel={() => {
                      down.current = undefined
                    }}
                    onPointerUp={(e) => {
                      const start = down.current
                      down.current = undefined
                      if (!start || e.pointerId !== start.pointer || Math.abs(e.clientX - start.x) < 5) return
                      const target = document
                        .elementFromPoint(e.clientX, e.clientY)
                        ?.closest<HTMLElement>('[data-tab]')
                      if (target?.dataset.tab) p.move(start.from, target.dataset.tab)
                    }}
                    onClick={() => p.choose(t.id)}
                  >
                    <Icon />
                    {t.kind}
                  </button>
                  <button className="icon" title={'Close ' + t.kind} onClick={() => confirmClose(t)}>
                    <X />
                  </button>
                </div>
              )
            })}
          </div>
          <button className="icon" title="Add panel tab" onClick={() => p.setMenu(!p.menu)}>
            <Plus />
          </button>
          <button
            className="icon"
            title={wide ? 'Restore panel' : 'Expand panel'}
            onClick={() => p.max(!wide)}
          >
            {wide ? <Minimize2 /> : <Maximize2 />}
          </button>
        </header>
        {p.tabs.map((t) => {
          const visible = t === active && (t.kind === 'Browser' || t.cwd === cwd)
          return (
            <div
              key={t.id}
              className="toolbody"
              style={{ display: visible ? 'flex' : 'none' }}
              onPaste={(e) => e.stopPropagation()}
            >
              {t.kind === 'Browser' ? (
                <WebPanel
                  control={
                    toggleAccess && (
                      <button
                        type="button"
                        title={access ? 'Turn off Claude panel control' : 'Enable Claude panel control'}
                        disabled={!access && (chat?.status === 'running' || chat?.status === 'stopping')}
                        aria-pressed={access}
                        className={'icon ' + (access ? 'selected' : '')}
                        onClick={toggleAccess}
                      >
                        <MousePointer2 />
                      </button>
                    )
                  }
                  tab={t}
                  visible={visible && !blocked && !p.menu && !resizing && !closing}
                />
              ) : t.kind === 'Files' ? (
                <FileView
                  current={visible}
                  git={t.cwd === cwd ? git : undefined}
                  refreshGit={refresh}
                  command={t.command}
                  request={t.request}
                  cwd={t.cwd}
                  attach={attach}
                />
              ) : t.kind === 'Context' ? (
                visible &&
                (chat && !chat.manager ? (
                  <ContextInspector key={chat.id} chat={chat} changed={contextChanged} />
                ) : (
                  <small>Open a main conversation.</small>
                ))
              ) : t.kind === 'Memory' ? (
                visible &&
                (chat && !chat.manager ? (
                  <MemoryPanel key={chat.id} chat={chat} />
                ) : (
                  <small>Open a main conversation.</small>
                ))
              ) : t.kind === 'Side Chat' ? (
                visible && sideChat
              ) : t.kind === 'Swarm Board' ? (
                visible &&
                (swarm || <small>Select an Antigravity conversation to open its native board.</small>)
              ) : t.kind === 'Sub-agents' ? (
                visible && <AgentPanel chat={chat} />
              ) : t.kind === 'Review' ? (
                t.cwd === cwd && review
              ) : (
                <Suspense fallback={<small>Opening terminal…</small>}>
                  <TerminalView cwd={t.cwd} visible={visible} onClose={() => confirmClose(t)} />
                </Suspense>
              )}
            </div>
          )
        })}
        {closing && (
          <div className="closePrompt">
            <b>Close this terminal?</b>
            <p>
              Keep the shell running and reopen it from Panels, or stop the shell and its child processes.
            </p>
            <footer>
              <button onClick={() => confirm(undefined)}>Cancel</button>
              <button
                onClick={() => {
                  p.close(closing, true)
                  confirm(undefined)
                }}
              >
                Keep running
              </button>
              <button
                className="primary"
                onClick={() => {
                  p.close(closing)
                  confirm(undefined)
                }}
              >
                Stop terminal
              </button>
            </footer>
          </div>
        )}
      </section>
      {p.menu && (
        <div
          className="menuCover"
          onMouseDown={(e) => {
            if (e.currentTarget === e.target) p.setMenu(false)
          }}
        >
          <section className="panelmenu">
            <small>OPEN IN THIS PANEL</small>
            {(Object.keys(icons) as Kind[])
              .filter((k) => k !== 'Swarm Board' || chat?.runtime === 'agy')
              .map((k) => {
                const Icon = icons[k]
                return (
                  <button
                    key={k}
                    className="row"
                    onClick={() => {
                      p.open(k)
                      if (k === 'Review') refresh()
                    }}
                  >
                    <Icon />
                    {k}
                    {p.tabs.some((t) => t.cwd === cwd && t.kind === k && t.parked) && <small>Reopen</small>}
                    {p.visibleTabs.some((t) => t.kind === k) && <i className="dot" />}
                  </button>
                )
              })}
            {(toggleAccess || access) && (
              <button
                className="row controlToggle"
                role="switch"
                aria-label="Claude panel control"
                aria-checked={access}
                disabled={!access && (chat?.status === 'running' || chat?.status === 'stopping')}
                onClick={toggleAccess}
              >
                <Globe />
                Claude control <b>{access ? 'On' : 'Off'}</b>
              </button>
            )}
          </section>
        </div>
      )}
    </>
  )
}
