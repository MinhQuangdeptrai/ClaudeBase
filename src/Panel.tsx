import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  FolderOpen,
  Globe,
  House,
  GitCompare,
  Maximize2,
  Minimize2,
  PanelRight,
  Plus,
  RefreshCw,
  SquareTerminal,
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
  Claude: SquareTerminal,
}
type Kind = keyof typeof icons
interface Tab {
  id: string
  kind: Kind
  cwd: string
  command?: string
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
      ? { ...old, command: command ?? old.command }
      : { id: crypto.randomUUID(), kind, cwd, command }
    setTabs((l) => (old ? l.map((t) => (t.id === old.id ? tab : t)) : [...l, tab]))
    choose(tab.id)
  }
  function close(tab: Tab) {
    const rest = tabs.filter((t) => t !== tab)
    if (active === tab) choose(rest.filter((t) => t.kind === 'Browser' || t.cwd === cwd).at(-1)?.id || '')
    setTabs(rest)
  }
  const visibleTabs = tabs.filter((t) => t.kind === 'Browser' || t.cwd === cwd)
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
  return { active, tabs, visibleTabs, choose, close, open, menu, setMenu, toggle, wide, max, width, size }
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
function WebPanel({ visible }: { visible: boolean }) {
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
    </>
  )
}
export function Panel({
  panels: p,
  cwd,
  blocked,
  review,
  attach,
  refresh,
}: {
  panels: Panels
  cwd: string
  blocked: boolean
  review: ReactNode
  attach: (name: string) => void
  refresh: () => void
}) {
  const { active, wide } = p
  const [resizing, resize] = useState(false)
  const [closing, confirm] = useState<Tab>()
  const el = useRef<HTMLDivElement>(null)
  const confirmClose = (t: Tab) => {
    if (['Claude', 'Terminal'].includes(t.kind)) confirm(t)
    else p.close(t)
  }
  useEffect(() => {
    confirm(undefined)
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
          <div>
            {p.visibleTabs.map((t) => {
              const Icon = icons[t.kind]
              return (
                <button
                  key={t.id}
                  title={t.kind}
                  className={active === t ? 'selected' : ''}
                  onClick={() => p.choose(t.id)}
                >
                  <Icon />
                  {t === active && t.kind}
                </button>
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
          <button className="icon" title="Close tab" onClick={() => active && confirmClose(active)}>
            <X />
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
                <WebPanel visible={visible && !blocked && !p.menu && !resizing && !closing} />
              ) : t.kind === 'Files' ? (
                <FileView cwd={t.cwd} attach={attach} />
              ) : t.kind === 'Review' ? (
                visible && review
              ) : (
                <Suspense fallback={<small>Opening terminal…</small>}>
                  <TerminalView
                    cwd={t.cwd}
                    visible={visible}
                    claude={t.kind === 'Claude'}
                    command={t.command}
                    onClose={() => confirmClose(t)}
                  />
                </Suspense>
              )}
            </div>
          )
        })}
        {closing && (
          <div className="closePrompt">
            <b>Stop this terminal?</b>
            <p>Closing this tab ends the shell and its running processes.</p>
            <footer>
              <button onClick={() => confirm(undefined)}>Cancel</button>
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
            {(Object.keys(icons) as Kind[]).map((k) => {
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
                  {k === 'Claude' ? 'Claude Code terminal' : k}
                  {p.visibleTabs.some((t) => t.kind === k) && <i className="dot" />}
                </button>
              )
            })}
          </section>
        </div>
      )}
    </>
  )
}
