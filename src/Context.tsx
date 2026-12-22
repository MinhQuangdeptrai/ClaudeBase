import { useState } from 'react'
import type { Usage } from './shared'
const number = (n?: number) => (n == null ? 'Unavailable' : n.toLocaleString())
export function Context({
  usage,
  compact,
  open,
  toggle,
  canCompact,
  submit,
  stale,
}: {
  usage?: Usage
  compact?: Usage['compact']
  open: boolean
  toggle: () => void
  canCompact: boolean
  submit: () => void
  stale: boolean
}) {
  const [confirm, ask] = useState(false)
  const limit = usage?.limit,
    used = usage?.context
  const pct = used == null || !limit ? null : Math.round((used / limit) * 100)
  const rows = usage?.breakdown || []
  const categories = [
    ['System prompt', 'system_prompt'],
    ['Skills & tools', 'skills', 'system_tools', 'mcp_tools', 'mcp_instructions', 'custom_agents'],
    ['Memory files', 'memory_files'],
    ['Messages & tool results', 'messages'],
  ]
  const totals = categories.map(([, ...ids]) => {
    const items = rows.filter((r) => r.kind === 'used' && ids.includes(r.id || ''))
    return items.length ? items.reduce((a, r) => a + r.tokens, 0) : undefined
  })
  const attributed = totals.reduce<number>((s, n) => s + (n || 0), 0)
  const other = used != null && used >= attributed ? used - attributed : undefined
  const free = rows.find((r) => r.kind === 'free')?.tokens
  const reserve = rows.find((r) => r.kind === 'buffer')?.tokens
  const segments = [...totals, other, reserve]
  const accent = pct === null ? 'var(--dim)' : pct < 60 ? 'var(--good)' : pct <= 85 ? '#dc9a35' : 'var(--bad)'
  return (
    <div className="contextBox">
      <button
        className="contextTrigger"
        data-trigger
        aria-expanded={open}
        title="Context inspector"
        onClick={() => {
          ask(false)
          toggle()
        }}
      >
        <svg viewBox="0 0 20 20" aria-hidden>
          <circle cx="10" cy="10" r="8" stroke="var(--line)" strokeWidth="3" fill="none" />
          <circle
            cx="10"
            cy="10"
            r="8"
            stroke={accent}
            strokeWidth="3"
            fill="none"
            pathLength="100"
            strokeDasharray={Math.min(100, pct ?? 0) + ' 100'}
            transform="rotate(-90 10 10)"
          />
        </svg>
        {pct === null ? '—' : pct + '%'}
      </button>
      {open && (
        <section className="pickerMenu inspector" aria-label="Context utilization">
          <header>
            Context window{' '}
            <strong style={{ color: accent }}>{pct === null ? 'Unavailable' : pct + '%'}</strong>
          </header>
          <p>
            {limit
              ? number(used) + ' of ' + number(limit) + ' tokens · CLI estimate'
              : 'No window report. Run /context in Claude Code for details.'}
          </p>
          {stale && usage && <p>Last reported snapshot</p>}
          {limit && (
            <div className="segments">
              {segments.map((n, i) =>
                n ? <i key={i} className={'seg' + i} style={{ width: (n / limit) * 100 + '%' }} /> : null,
              )}
            </div>
          )}
          <dl>
            {[...categories.map((c) => c[0]), 'Other / unclassified', 'Compact reserve', 'Available'].map(
              (label, i) => (
                <div key={label}>
                  <dt>
                    <i className={'seg' + i} />
                    {label}
                  </dt>
                  <dd>{number([...segments, free][i])}</dd>
                </div>
              ),
            )}
          </dl>
          <p>
            Separate file contents, tool results and conversation counts are unavailable. Deferred tools are
            outside the window.
          </p>
          <p>
            Last compaction ·{' '}
            {compact
              ? new Date(compact.at).toLocaleString() +
                ' · ' +
                compact.trigger +
                ' · ' +
                number(compact.before) +
                ' → ' +
                number(compact.after)
              : 'Unavailable'}
          </p>
          {confirm ? (
            <div className="confirmCompact">
              <p>Send /compact to Claude Code? This changes the session context and may consume tokens.</p>
              <button onClick={() => ask(false)}>Cancel</button>
              <button
                disabled={!canCompact}
                onClick={() => {
                  ask(false)
                  submit()
                }}
              >
                Run /compact
              </button>
            </div>
          ) : (
            <button
              className="compactNow"
              disabled={!canCompact}
              title="Requires a saved, idle session with /compact and an empty composer"
              onClick={() => ask(true)}
            >
              Compact now
            </button>
          )}
        </section>
      )}
    </div>
  )
}
