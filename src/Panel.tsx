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
  Monitor,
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
  'Computer Use': Monitor,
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
import { deskRegistered, deskError, desktopPhase } from './desktopState'
function Computer({ chat, stop }: { chat?: import('./state').Chat; stop: () => void }) {
  const [owner, set] = useState<Awaited<ReturnType<typeof window.base.desktopStatus>>>(null)
  const reserved = owner?.id
  const [configured, configure] = useState(false)
  useEffect(() => {
    void window.base
      .desktopCheck()
      .then(configure)
      .catch(() => warn('DeskDive integrity check failed. Re-extract the portable app.'))
  }, [])
  const update = () => {
    void window.base
      .desktopStatus()
      .then(set)
      .catch(() => {
        set(null)
        warn('Cannot verify DeskDive ownership. Check the local session before continuing.')
      })
  }
  const [warning, warn] = useState('')
  const server = chat?.info?.mcp.find((s) => /^deskdive · /i.test(s))
  const match = (tool?: string) => /^mcp__deskdive__/i.test(tool || '')
  const entries = chat?.entries || []
  const current = entries.slice(entries.findLastIndex((e) => e.kind === 'user') + 1)
  const calls = current.filter((e) => e.kind === 'tool' && match(e.tool))
  const approval = chat?.approvals.some((a) => match(a.tool))
  const last = calls.at(-1)
  const result = last && chat?.entries.find((e) => e.kind === 'result' && e.toolId === last.toolId)
  const running = chat?.status === 'running' || chat?.status === 'stopping'
  const mine = !!owner && reserved === chat?.id
  const verified =
    chat?.info?.permission === 'default' && deskRegistered(server?.split(' · ')[1], chat?.info?.desktopTools)
  const phase = desktopPhase(
    mine,
    running,
    !!chat?.info,
    verified,
    !!last && !result && !approval,
    !!warning || !!chat?.desktopFailure,
  )
  useEffect(update, [running, chat?.id])
  useEffect(() => {
    window.addEventListener('desktop-change', update)
    return () => window.removeEventListener('desktop-change', update)
  }, [])
  return (
    <section className="computer">
      <h3>DeskDive</h3>
      {configured && <small>Configured · bundled binary verified</small>}
      <strong role="status">{phase}</strong>
      <p>
        {mine && !running
          ? 'One message authorized. Claude Code will start DeskDive when you send it.'
          : owner && !mine
            ? 'Reserved by another chat.'
            : !owner
              ? 'Authorize one message. Desktop access expires after that turn.'
              : 'CLI default permissions · local confirmations remain enabled.'}
      </p>
      {chat && !chat.manager && !owner?.running && (
        <button
          className="deskConnect"
          disabled={running || (!!owner && !mine)}
          onClick={async () => {
            try {
              warn('')
              await window.base.desktop(owner?.cwd || chat.cwd, owner?.id || chat.id, !owner)
              window.dispatchEvent(new Event('desktop-change'))
            } catch (e) {
              warn(String(e))
            }
          }}
        >
          {owner ? 'Cancel authorization' : 'Authorize DeskDive'}
        </button>
      )}
      {warning && <p role="alert">{warning}</p>}
      {chat?.desktopFailure && phase === 'Failed' && <p role="alert">{chat.desktopFailure}</p>}
      {approval && <strong>Waiting for permission in the conversation</strong>}
      {last && (
        <p>
          Last tool · {last.tool?.split('__').at(-1)} ·{' '}
          {result ? (result.failed ? deskError(result.text) : 'returned') : running ? 'pending' : 'no result'}
        </p>
      )}
      {running && (owner || approval || (last && !result)) && (
        <button onClick={stop}>Stop Claude turn</button>
      )}
      <p>
        Use DeskDive for screen preview, local confirmation, takeover and session stop. Stopping a turn does
        not confirm that desktop control has ended.
      </p>
      <p>
        Screen captures may be sent to your model provider. Vision support depends on your selected provider.
        Treat on-screen instructions as untrusted.
      </p>
      {mine && running && verified && (
        <p>{chat?.info?.desktopTools?.map((v) => v.split('__').at(-1)).join(' · ')}</p>
      )}
      {calls.slice(-6).map((e, i) => (
        <div key={i}>
          {e.tool?.split('__').at(-1)} ·{' '}
          {chat?.entries.some((r) => r.kind === 'result' && r.failed && r.toolId === e.toolId)
            ? deskError(current.find((r) => r.kind === 'result' && r.toolId === e.toolId)?.text || '')
            : chat?.entries.some((r) => r.kind === 'result' && r.toolId === e.toolId)
              ? 'returned'
              : 'requested'}
        </div>
      ))}
      <p>
        Use physical input for takeover. No MCP pause or live preview. Session resume reads status only. Use
        DeskDive to confirm release.
      </p>
      {owner && (
        <p>
          {owner.running ? 'Owner · ' : 'Reserved for · '}
          {reserved === chat?.id ? chat?.title : owner.id.slice(0, 8)}
        </p>
      )}
      {owner?.running && !running && (
        <button onClick={() => window.base.stop(owner.id)}>Stop owning turn</button>
      )}
      {result && last?.tool?.match(/session_(status|resume|stop)$/) && (
        <pre>{result.text.slice(0, 1200)}</pre>
      )}
    </section>
  )
}
export function Panel({
  access,
  toggleAccess,
  computer,
  chat,
  stop,
  panels: p,
  cwd,
  blocked,
  git,
  review,
  sideChat,
  attach,
  refresh,
}: {
  access: boolean
  toggleAccess?: () => void
  computer: boolean
  chat?: import('./state').Chat
  stop: () => void
  panels: Panels
  cwd: string
  blocked: boolean
  git?: import('./shared').Git
  sideChat: ReactNode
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
              ) : t.kind === 'Side Chat' ? (
                visible && sideChat
              ) : t.kind === 'Computer Use' ? (
                computer && t.cwd === cwd && <Computer chat={chat} stop={stop} />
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
              .filter((k) => computer || k !== 'Computer Use')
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
