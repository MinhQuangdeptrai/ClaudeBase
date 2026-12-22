import { useState, useEffect } from 'react'
import { ArrowLeft, Check, Search, RefreshCw } from 'lucide-react'
import type { Prefs, Theme } from './api'
import type { Chat } from './state'
import { locatePet } from './Clawd'
import { usageDetail } from './Processing'
type Switch = [boolean, (next: boolean) => void]
function Toggle({ value: [on, change], title }: { value: Switch; title: string }) {
  return (
    <button role="switch" aria-checked={on} className="row" onClick={() => change(!on)}>
      {title}
      <i />
    </button>
  )
}
function Metrics() {
  const [m, set] = useState<Awaited<ReturnType<typeof window.base.diagnostics>>>()
  const refresh = () => void window.base.diagnostics().then(set)
  useEffect(refresh, [])
  return (
    <>
      <p>
        Electron processes · combined working set, including shared memory. Refresh to sample CPU since the
        previous reading.
      </p>
      <button className="row" onClick={refresh}>
        {m ? m.processes + ' processes · ' + m.memory + ' MiB · ' + m.cpu.toFixed(2) + '% CPU' : 'Reading…'}{' '}
        <RefreshCw />
      </button>
    </>
  )
}
export function Settings({
  prefs,
  model,
  fallbackModels,
  change,
  view,
  version,
  gateway,
  c,
  show,
  animate,
  external,
  computer,
  available,
  terminal,
  permission,
}: {
  prefs: Prefs
  fallbackModels: React.ReactNode
  model: string
  change: (theme: Theme) => void
  view: (v: string) => void
  version?: string
  gateway?: string
  c?: Chat
  show: Switch
  animate: Switch
  external: Switch
  computer: Switch
  available?: boolean
  terminal: () => void
  permission: string
}) {
  const [selected, choose] = useState('General')
  const [q, query] = useState('')
  const config = (scope: Parameters<typeof window.base.config>[1], title: string) => (
    <button className="row" onClick={() => window.base.config(prefs.cwd, scope)}>
      {title} ↗
    </button>
  )
  const pages = [
    [
      'General',
      'browser links external default',
      <>
        <Toggle value={external} title="Open website links in the default browser" />
        <p>Otherwise links open in the built-in Browser panel.</p>
      </>,
    ],
    [
      'Appearance',
      'light dark system theme',
      <div className="themeGrid">
        {(['dark', 'light', 'system'] as const).map((t) => (
          <button key={t} aria-pressed={prefs.theme === t} onClick={() => change(t)}>
            <i className={'sample ' + t} />
            {t}
            {prefs.theme === t && <Check />}
          </button>
        ))}
      </div>,
    ],
    [
      'Clawd',
      'mascot pet motion animations',
      <>
        <Toggle value={show} title="Show Clawd above the prompt" />
        <Toggle value={animate} title="Animate Clawd" />
        <p>Reduced motion follows Windows.</p>
        {available === false ? (
          <p>Claude Pet unavailable. Local sprites.ts missing or incompatible. See docs/CLAWD.md.</p>
        ) : (
          available && <p>Verified local Claude Pet library</p>
        )}
        <button className="row" onClick={locatePet}>
          Choose local sprites.ts…
        </button>
      </>,
    ],
    ['Performance', 'cpu memory diagnostics processes', <Metrics />],
    [
      'Shortcuts',
      'keyboard commands terminal',
      <>
        {[
          'New session|Ctrl N',
          'Search sessions|Ctrl K',
          'Terminal|Ctrl + backtick',
          'Settings|Ctrl ,',
          'Add line|Shift Enter',
          'Stop turn|Esc',
        ].map((s) => (
          <p key={s}>
            {s.split('|')[0]} <kbd>{s.split('|')[1]}</kbd>
          </p>
        ))}
      </>,
    ],
    [
      'Models & API',
      'provider gateway endpoint effort thinking ultracode ' + model,
      <>
        {c ? (
          <button className="row" title="Choose model" onClick={() => view('Model')}>
            Model · {model}
          </button>
        ) : (
          fallbackModels
        )}
        <p>Endpoint · {gateway || 'CLI default'}</p>
        {config('user', 'Open user settings')}
      </>,
    ],
    [
      'Permissions',
      'access approval plan mode safety',
      <>
        <p>Permission mode · {permission}</p>
        {c && (
          <button className="row" onClick={() => view('Permissions')}>
            Choose permission mode
          </button>
        )}
        {config('user', 'Open user settings')}
        {c && config('local', 'Local settings')}
      </>,
    ],
    [
      'MCP Servers',
      'deskdive computer use extensions',
      <>
        <Toggle value={computer} title="Show Computer Use panel" />
        <p>
          Read-only view of DeskDive events. Enabling the panel starts no servers and grants no permissions.
        </p>
        {c && config('mcp', '.mcp.json')}
        {c?.info ? (
          <>
            <p>Last CLI initialization</p>
            {c.info.mcp.map((v) => (
              <p key={v}>{v}</p>
            ))}
          </>
        ) : (
          <p>No server status reported yet.</p>
        )}
      </>,
    ],
    [
      'Hooks & Skills',
      'project instructions CLAUDE.md',
      <>
        {config('user', 'Open user settings')}
        {c && config('project', 'Project settings & hooks')}
        {c && config('instructions', 'CLAUDE.md')}
        <p>{c?.info?.skills.join(' · ')}</p>
        <button className="row" onClick={() => view('Commands')}>
          Commands and skills
        </button>
      </>,
    ],
    ['Usage', 'tokens context cache cost', <p>{usageDetail(c?.total)}</p>],
    [
      'Advanced',
      'claude code console CLI installation session authentication diagnostics raw',
      <>
        {c && (
          <details className="diagnosticOutput">
            <summary>Assistant output · current conversation</summary>
            {c.entries
              .filter((e) => e.kind === 'assistant' && !e.parent)
              .map((e, i) => (
                <pre key={i}>{e.text}</pre>
              ))}
          </details>
        )}
        <button className="row" onClick={() => view('Claude Code')}>
          Claude Code configuration
        </button>
        {c && (
          <button className="row" onClick={terminal}>
            Open Claude Code console
          </button>
        )}
      </>,
    ],
    [
      'About',
      'version license',
      <>
        <h3>ClaudeBase 1.4</h3>
        <p>Claude Code {version || 'unavailable'}</p>
        <p>Third-party notices are available in THIRD-PARTY.txt and docs.</p>
      </>,
    ],
  ] as const
  const filtered = pages.filter(([title, keywords]) =>
    (title + ' ' + keywords).toLowerCase().includes(q.trim().toLowerCase()),
  )
  const current = filtered.find(([title]) => title === selected) || filtered[0]
  return (
    <section className="settingsPage" aria-label="Settings">
      <div className="settingsNav">
        <button onClick={() => view('')}>
          <ArrowLeft /> Back to chat
        </button>
        <label>
          <Search />
          <input
            autoFocus
            type="search"
            placeholder="Search settings"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
        </label>
        {filtered.map(([name]) => (
          <div key={name}>
            {!q && ['General', 'Models & API'].includes(name) && (
              <small>{name === 'General' ? 'Application' : 'Claude Code'}</small>
            )}
            <button
              className={'row ' + (current?.[0] === name ? 'selected' : '')}
              onClick={() => choose(name)}
            >
              {name}
            </button>
          </div>
        ))}
      </div>
      <div className="settingsContent">
        {current ? (
          <>
            <small>Settings / {current[0]}</small>
            <h1>{current[0]}</h1>
            <div key={current[0]}>{current[2]}</div>
          </>
        ) : (
          <p>No matching settings.</p>
        )}
      </div>
    </section>
  )
}
