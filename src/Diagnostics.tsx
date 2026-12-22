import { useState, useEffect } from 'react'
import type { API, Maintenance } from './api'
import type { Chat } from './state'
import { measurements } from './performance'
const api = window.base
function Export({ data }: { data: unknown }) {
  const [ok, set] = useState(false)
  return (
    <button
      className="row"
      onClick={async () => {
        await api.copyText(JSON.stringify(data, null, 2))
        set(true)
      }}
    >
      {ok ? 'Copied' : 'Copy sanitized report'}
    </button>
  )
}
export function Doctor({ cwd }: { cwd: string }) {
  const [rows, set] = useState<Awaited<ReturnType<API['doctor']>>>()
  const [busy, pending] = useState(false)
  return (
    <div className="inspect">
      <p>
        Check inherited command resolution and local manifests. Version probes use your home directory. No
        environment values are exported.
      </p>
      <div className="actions15">
        <button
          className="primary"
          disabled={busy}
          onClick={async () => {
            pending(true)
            try {
              set(await api.doctor(cwd))
            } finally {
              pending(false)
            }
          }}
        >
          {busy ? 'Checking…' : rows ? 'Refresh diagnostics' : 'Run diagnostics'}
        </button>
        <button onClick={() => api.config(cwd, 'user')}>Claude settings ↗</button>
        {rows && <Export data={rows.map(({ name, result }) => ({ name, result }))} />}
      </div>
      {rows?.map((r) => (
        <div className="diag" key={r.name}>
          <b>{r.name}</b>
          <div>
            {r.result}
            <small>{r.path}</small>
          </div>
        </div>
      ))}
    </div>
  )
}
function cpu(value: number) {
  return Number.isFinite(value) && value >= 0 ? value.toFixed(2) + '%' : 'Unavailable'
}
export function Performance({ chat }: { chat?: Chat }) {
  const [profile, set] = useState(localStorage.getItem('profile') || 'Balanced')
  const [m, show] = useState<Awaited<ReturnType<API['diagnostics']>>>()
  const [sample, put] = useState<{ ipc: number; frame: number; dropped: number }>()
  const [busy, lock] = useState(false)
  async function run() {
    lock(true)
    try {
      const start = performance.now()
      await api.ping()
      const ipc = +(performance.now() - start).toFixed(2)
      show(await api.diagnostics())
      let prev = 0
      const gaps: number[] = []
      for (let i = 0; i < 41; i++) {
        const t = await new Promise<number>((resolve) => requestAnimationFrame(resolve))
        if (prev) gaps.push(t - prev)
        prev = t
      }
      put({
        ipc,
        frame: +(gaps.reduce((a, b) => a + b) / gaps.length).toFixed(2),
        dropped: gaps.reduce((a, b) => a + Math.max(0, Math.round(b / 16.67) - 1), 0),
      })
    } finally {
      lock(false)
    }
  }
  useEffect(() => {
    void run()
  }, [])
  const t = chat?.timing
  const values = {
    'Startup · shell': measurements.startup,
    'Session switch': measurements.switchMs,
    'Last Markdown commit': measurements.format,
    'IPC round trip': sample?.ipc,
    'Frame time · 40 intervals': sample?.frame,
    'CLI · first event': t?.first,
    'CLI · first text delta': t?.delta,
    'CLI · completion': t?.end,
  }
  return (
    <div className="inspect">
      <div className="actions15">
        {['Visual', 'Balanced', 'Performance'].map((v) => (
          <button
            key={v}
            aria-pressed={profile === v}
            onClick={() => {
              localStorage.setItem('profile', v)
              set(v)
              window.dispatchEvent(new Event('profile'))
            }}
          >
            {v}
          </button>
        ))}
      </div>
      <p>
        Electron working sets include shared pages. CLI and external tools are excluded. CLI timings include
        startup, provider and tools.
      </p>
      <div className="actions15">
        <button disabled={busy} onClick={run}>
          {busy ? 'Sampling…' : 'Refresh'}
        </button>
        <Export data={{ values, sample, m, cache: measurements.cache, bytes: measurements.bytes }} />
      </div>
      {m && (
        <>
          <h3>
            {m.processes} processes · {m.memory} MiB · {cpu(m.cpu)} CPU
          </h3>
          {m.details.map((r, i) => (
            <div key={i} className="pair">
              {r.name}
              <span>
                {r.memory} MiB · {cpu(r.cpu)}
              </span>
            </div>
          ))}
          <p>
            {m.cli} active CLI slots · {measurements.cache} cached chats ·{' '}
            {(measurements.bytes / 1048576).toFixed(2)} MiB text · {sample?.dropped ?? '—'} missed frames at
            60 Hz
          </p>
        </>
      )}
      {Object.entries(values).map(([key, value]) => (
        <div className="pair" key={key}>
          {key}
          <span>{value != null ? value + ' ms' : '—'}</span>
        </div>
      ))}
    </div>
  )
}
export function Updates() {
  const [m, set] = useState<Maintenance>(),
    [busy, lock] = useState(''),
    [error, warn] = useState('')
  const [confirm, ask] = useState(false)
  async function run(action: Parameters<API['maintenance']>[0]) {
    lock(action)
    ask(false)
    warn('')
    try {
      const v = await api.maintenance(action)
      set(v)
      localStorage.setItem('update.available', v.available ? 'yes' : 'no')
      window.dispatchEvent(new Event('version'))
    } catch (e) {
      warn(String(e))
    } finally {
      lock('')
    }
  }
  useEffect(() => {
    void run('info')
  }, [])
  return (
    <div className="inspect">
      <h3>Claude Code {m?.version}</h3>
      <p>{m?.path}</p>
      <p>
        {m?.method} · {m?.channel}
      </p>
      <p>
        {m?.latest
          ? m.available
            ? 'Available · ' + m.latest
            : 'Up to date · ' + m.latest
          : 'No release check yet'}
      </p>
      <div className="actions15">
        <button disabled={!!busy} onClick={() => run('check')}>
          {error ? 'Retry check' : 'Check for updates'}
        </button>
        <button disabled={!m?.native || !!busy || m.busy} onClick={() => ask(true)}>
          Update Claude Code
        </button>
        <button onClick={() => api.maintenance('notes')}>Release notes ↗</button>
      </div>
      {confirm && (
        <p>
          Run claude update for this installation?{' '}
          <button className="primary" onClick={() => run('update')}>
            Update now
          </button>
          <button onClick={() => ask(false)}>Later</button>
        </p>
      )}
      {m?.busy && <p>Deferred. Finish sessions and close terminals, then check again.</p>}
      {busy && <p role="status">{busy === 'update' ? 'Running claude update…' : 'Checking…'}</p>}
      <p>{error || m?.error || m?.result}</p>
      <p>ClaudeBase is updated separately.</p>
    </div>
  )
}
