import { useEffect, useState } from 'react'
import type { Price, UsageFilter, UsageRow } from './usage'
import type { Chat } from './state'
import './memory.css'
import { ProviderDetails, type ProviderView } from './ProviderUsage'

const api = window.base
const format = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString(undefined, { maximumFractionDigits: 6 })
    : 'Unavailable'
const fields = [
  ['input', 'Reported uncached input'],
  ['output', 'Output'],
  ['cacheRead', 'Cache read'],
  ['cacheWrite', 'Cache creation'],
  ['roundTrips', 'Main model round-trips'],
] as const
const money = (value?: number, currency?: string) =>
  value === undefined ? 'Unavailable' : format(value) + ' ' + currency
function TurnDetails({ row }: { row: UsageRow }) {
  const usage = row.usage
  const knownInput = [usage?.input, usage?.cacheRead, usage?.cacheWrite]
  return (
    <details className="memNote">
      <summary>
        {new Date(row.stamp).toLocaleString()} · {row.runtime === 'agy' ? 'Antigravity' : 'Claude Code'} ·{' '}
        {row.model || 'Model unknown'} · {row.status}
      </summary>
      <small>
        {row.title || 'Conversation'} · {row.project.split(/[\\/]/).at(-1)}
      </small>
      <dl>
        <dt>Effort</dt>
        <dd>{row.effort || 'Unavailable'}</dd>
        <dt>Duration</dt>
        <dd>
          {format(usage?.duration)}
          {usage?.duration !== undefined ? ' ms' : ''}
        </dd>
        <dt>API duration</dt>
        <dd>{format(usage?.apiDuration)}</dd>
        <dt>Input including cache</dt>
        <dd>
          {format(
            knownInput.every((n) => typeof n === 'number')
              ? knownInput.reduce<number>((sum, n) => sum + n!, 0)
              : undefined,
          )}
        </dd>
        {fields.map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>{format(usage?.[key])}</dd>
          </div>
        ))}
        <dt>Handoff text</dt>
        <dd>{format(row.handoffChars)} characters</dd>
        <dt>Injected memory</dt>
        <dd>{row.memoryChars == null ? 'Unavailable' : format(row.memoryChars) + ' characters'}</dd>
        <dt>Estimated cost at configured rates</dt>
        <dd>{money(row.estimated, row.currency)}</dd>
        <dt>Native cost estimate</dt>
        <dd>
          {money(usage?.cost, 'USD')}{' '}
          {usage?.costScope || (usage?.cost !== undefined ? '· scope may be cumulative' : '')}
        </dd>
        <dt>Actual billed cost</dt>
        <dd>Unavailable</dd>
        <dt>Observed agents / retries</dt>
        <dd>
          {format(usage?.observedAgents)} / {format(usage?.retries)}
        </dd>
      </dl>
      {usage?.breakdown?.length ? (
        <details>
          <summary>Native context snapshot · {format(usage.context)} tokens</summary>
          {usage.breakdown.map((entry, i) => (
            <div key={i}>
              {entry.name} · {format(entry.tokens)}
            </div>
          ))}
        </details>
      ) : null}
      {usage?.compact && (
        <p>
          Compaction · {usage.compact.trigger} · before {format(usage.compact.before)} · after{' '}
          {format(usage.compact.after)}
        </p>
      )}
      {usage?.models && (
        <details>
          <summary>Native per-model totals · may include previous turns and internal calls</summary>
          {Object.entries(usage.models).map(([model, n]) => (
            <p key={model}>
              {model} · {format(n.input)} input · {format(n.cacheRead)} read · {format(n.cacheWrite)} created
              · {format(n.output)} output
            </p>
          ))}
        </details>
      )}
      <small>
        {row.runtime === 'agy'
          ? 'ACP duration and model when available. Token accounting unavailable.'
          : 'SDK result metrics. Token categories reflect the configured provider response. Billable counts and internal request itemization are unverified.'}
      </small>
    </details>
  )
}
const day = 86400000
const today = () => {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}
export function UsageCenter({
  chat,
  provider,
  model,
}: {
  chat?: Chat
  provider: ProviderView
  model: string
}) {
  const [period, setPeriod] = useState('7')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [group, setGroup] =
    useState<keyof Pick<UsageRow, 'runtime' | 'model' | 'project' | 'conversation'>>('runtime')
  const [before, setBefore] = useState<number>()
  const [update, refresh] = useState(0)
  const [error, warn] = useState('')
  const [data, setData] = useState<Awaited<ReturnType<typeof api.usage>>>()
  const filter: UsageFilter = {
    from:
      period === 'custom'
        ? new Date(start + 'T00:00').getTime()
        : period === 'current'
          ? 0
          : today() - (Number(period) - 1) * day,
    to: period === 'custom' ? new Date(end + 'T00:00').getTime() + day : today() + day,
    scope: period === 'current' && chat ? { cwd: chat.cwd, id: chat.id } : undefined,
    before,
  }
  useEffect(() => {
    if (!Number.isFinite(filter.from) || !Number.isFinite(filter.to) || filter.from >= filter.to) return
    let current = true
    api
      .usage(filter)
      .then((data) => {
        if (current) {
          setData(data)
          warn('')
        }
      })
      .catch((e) => {
        if (current) warn(String(e))
      })
    return () => {
      current = false
    }
  }, [period, start, end, chat?.id, update, before, chat?.status])
  const groups = new Map<string, UsageRow[]>()
  for (const row of data?.rows || []) {
    const key = group === 'conversation' ? row.conversation : row[group] || 'Unknown'
    const list = groups.get(key) || []
    list.push(row)
    groups.set(key, list)
  }
  const input = data?.totals
  const cache = [input?.input, input?.cacheRead, input?.cacheWrite]
  return (
    <div className="usageCenter">
      <details className="memNote">
        <summary>Provider account and quota</summary>
        <ProviderDetails view={provider} model={model} usage={chat?.usage} total={chat?.total} />
      </details>
      <div className="usageControls">
        <label>
          Range{' '}
          <select
            value={period}
            onChange={(e) => {
              setBefore(undefined)
              setPeriod(e.target.value)
            }}
          >
            <option value="1">Today</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="custom">Custom dates</option>
            {chat && !chat.manager && <option value="current">Current conversation</option>}
          </select>
        </label>
        <label>
          Group by{' '}
          <select value={group} onChange={(e) => setGroup(e.target.value as typeof group)}>
            <option value="runtime">Runtime</option>
            <option value="model">Model</option>
            <option value="project">Project</option>
            <option value="conversation">Conversation</option>
          </select>
        </label>
        <button onClick={() => refresh(update + 1)}>Refresh</button>
        {(['csv', 'json'] as const).map((fmt) => (
          <button key={fmt} onClick={() => api.usageExport(filter, fmt).catch((e) => warn(String(e)))}>
            Export {fmt.toUpperCase()}
          </button>
        ))}
      </div>
      {period === 'custom' && (
        <p>
          <input
            aria-label="From date"
            type="date"
            value={start}
            onChange={(e) => {
              setStart(e.target.value)
              setBefore(undefined)
            }}
          />{' '}
          –{' '}
          <input
            aria-label="Through date"
            type="date"
            value={end}
            onChange={(e) => {
              setEnd(e.target.value)
              setBefore(undefined)
            }}
          />
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {input && (
        <>
          <dl className="usageTotals">
            <div>
              <dt>Submissions</dt>
              <dd>{format(input.submissions)}</dd>
            </div>
            <div>
              <dt>Input including cache</dt>
              <dd>
                {format(
                  cache.every((n) => typeof n === 'number')
                    ? cache.reduce<number>((s, n) => s + Number(n), 0)
                    : undefined,
                )}
              </dd>
            </div>
            {fields.map(([key, label]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{format(input[key])}</dd>
              </div>
            ))}
            <div>
              <dt>Actual billed cost</dt>
              <dd>Unavailable</dd>
            </div>
          </dl>
          <small>
            Input available for {format(input.tokenCoverage)} submissions. Main-loop request count available
            for {format(input.requestCoverage)}. Antigravity request counts and historical terminal usage are
            unavailable.
          </small>
        </>
      )}
      <details className="memNote">
        <summary>Pricing · per million tokens</summary>
        <form
          className="usageControls"
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            const price = {
              provider: String(f.get('provider')).trim(),
              model: String(f.get('model')).trim(),
              currency: f.get('currency') as Price['currency'],
              input: Number(f.get('input')),
              read: Number(f.get('read')),
              create: Number(f.get('create')),
              output: Number(f.get('output')),
            }
            api
              .usagePrice(price)
              .then(() => refresh(update + 1))
              .catch((e) => warn(String(e)))
          }}
        >
          <label>
            Provider <input name="provider" placeholder="gateway.example" required />
          </label>
          <label>
            Exact model ID <input name="model" required />
          </label>
          <label>
            Currency{' '}
            <select name="currency">
              <option>USD</option>
              <option>VND</option>
            </select>
          </label>
          {(
            [
              ['input', 'Uncached input'],
              ['read', 'Cache read'],
              ['create', 'Cache creation'],
              ['output', 'Output'],
            ] as const
          ).map(([name, label]) => (
            <label key={name}>
              {label} <input type="number" min="0" step="any" name={name} required />
            </label>
          ))}
          <button>Save rates</button>
        </form>
        <small>
          Estimates cover Claude main-loop tokens only, at the rates entered here. Rates do not establish
          actual billing.
        </small>
        {data?.prices.map((price) => (
          <p key={price.provider + ' ' + price.model}>
            {price.provider} · {price.model} · {price.currency} · {price.input}/{price.read}/{price.create}/
            {price.output}
          </p>
        ))}
      </details>
      {[...groups].map(([key, rows]) => {
        const totals = new Map<string, number>()
        for (const row of rows)
          if (row.currency && row.estimated !== undefined)
            totals.set(row.currency, (totals.get(row.currency) || 0) + row.estimated)
        const label =
          group === 'conversation' ? rows[0].title : group === 'project' ? key.split(/[\\/]/).at(-1) : key
        return (
          <section key={key}>
            <h3>
              {label || 'Untitled'} · {rows.length} {rows.length === 1 ? 'turn' : 'turns'} on this page
            </h3>
            {[...totals].map(([currency, cost]) => (
              <small key={currency}>Estimated · {money(cost, currency)} </small>
            ))}
            {rows.map((row) => (
              <TurnDetails key={row.seq} row={row} />
            ))}
          </section>
        )
      })}
      {data?.next && <button onClick={() => setBefore(data.next)}>Older turns</button>}
      {before && <button onClick={() => setBefore(undefined)}>Newest turns</button>}
    </div>
  )
}
