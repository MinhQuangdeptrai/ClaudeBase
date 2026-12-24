import { Doctor, Performance, Updates } from './Diagnostics'
import { AgySettings } from './AgyView'
import { AgyPetSettings, type useAgyPetPrefs } from './AgyPet'
import { useState, useEffect } from 'react'
import { ArrowLeft, Check, Search, RefreshCw } from 'lucide-react'
import type { Prefs, Theme } from './api'
import type { Chat } from './state'
import { locatePet } from './Clawd'
import type { ProviderView } from './ProviderUsage'
import { UsageCenter } from './UsageCenter'
type Switch = [boolean, (next: boolean) => void]
function Toggle({ value: [on, change], title }: { value: Switch; title: string }) {
  return (
    <button role="switch" aria-checked={on} className="row" onClick={() => change(!on)}>
      {title}
      <i />
    </button>
  )
}
export function Settings({
  provider,
  agyPet,
  initialPage,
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
  available,
  terminal,
  permission,
}: {
  provider: ProviderView
  agyPet: ReturnType<typeof useAgyPetPrefs>
  initialPage?: string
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
  available?: boolean
  terminal: () => void
  permission: string
}) {
  const [selected, choose] = useState(initialPage || 'General')
  const [q, query] = useState('')
  const config = (scope: Parameters<typeof window.base.config>[1], title: string) => (
    <button className="row" onClick={() => window.base.config(prefs.cwd, scope)}>
      {title} ↗
    </button>
  )
  const pages = [
    ['Antigravity', 'runtime antigravity model path', <AgySettings />],
    ['AgyPet', 'antigravity mascot skin animations', <AgyPetSettings prefs={agyPet} />],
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
        {(['deep', 'dark', 'light', 'system'] as const).map((t) => (
          <button key={t} aria-pressed={prefs.theme === t} onClick={() => change(t)}>
            <i className={'sample ' + t} />
            {t === 'deep' ? 'Deep Dark' : t}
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
    ['Performance', 'cpu memory diagnostics processes', <Performance chat={c} />],
    ['Environment Doctor', 'python path git shell', <Doctor cwd={prefs.cwd} />],
    ['CLI Updates', 'version maintenance', <Updates />],
    [
      'Shortcuts',
      'keyboard commands terminal',
      <>
        {[
          'New session|Ctrl N',
          'Next session|Ctrl Tab',
          'Search sessions|Ctrl K',
          'Terminal|Ctrl + backtick',
          'Native Antigravity Swarm Board|Alt S',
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
      'extensions tools',
      <>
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
    [
      'Usage Center',
      'tokens cache cost billing export',
      <UsageCenter chat={c} provider={provider} model={c?.runtime === 'agy' ? c.agyModel || '' : model} />,
    ],
    [
      'Advanced',
      'claude code console CLI installation session authentication diagnostics raw',
      <>
        {c && (
          <details className="diagnosticOutput">
            <summary>Assistant output · current conversation</summary>
            {c.entries
              .filter((e) => e.kind === 'assistant' && !e.parent && !e.buffered)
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
        <h3>ClaudeBase 2.0 RC6</h3>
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
