import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, RefreshCw } from 'lucide-react'
import type { ProviderSnapshot, QuotaGroup } from './provider-usage'
import type { Usage } from './shared'
import './runtime.css'

const api = window.base
const number = (value?: number) =>
  value === undefined ? 'Unavailable' : value.toLocaleString(undefined, { maximumFractionDigits: 2 })
const vnd = (value: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(
    value,
  )
const date = (value: number) => new Date(value).toLocaleTimeString()
const readInterval = () => {
  const stored = Number(localStorage.getItem('provider.refreshMinutes') || 5)
  return Number.isInteger(stored) && stored >= 1 && stored <= 60 ? stored : 5
}
export function useProviderUsage(cwd: string, runtime: 'claude' | 'agy', finished?: number) {
  const [minutes, setMinutes] = useState(readInterval)
  const [result, setResult] = useState<{ key: string; snapshot: ProviderSnapshot }>()
  const [pending, setPending] = useState(false)
  const source = cwd + '\n' + runtime
  const current = useRef(source)
  current.current = source
  const refresh = useCallback(
    async (force = false) => {
      setPending(true)
      try {
        const snapshot = await api.providerStatus(cwd, runtime, force, minutes)
        if (current.current === source) setResult({ key: source, snapshot })
      } catch {
        if (current.current === source)
          setResult({
            key: source,
            snapshot: {
              kind: runtime === 'agy' ? 'antigravity' : 'other',
              stale: false,
              issue: 'Provider status unavailable.',
            },
          })
      } finally {
        if (current.current === source) setPending(false)
      }
    },
    [cwd, runtime, source, minutes],
  )
  useEffect(() => {
    if (!document.hidden) void refresh()
    const timer = setInterval(() => {
      if (!document.hidden) void refresh()
    }, minutes * 60_000)
    const visible = () => {
      if (!document.hidden) void refresh()
    }
    document.addEventListener('visibilitychange', visible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [refresh, minutes])
  useEffect(() => {
    if (finished && !document.hidden) void refresh(true)
  }, [finished, refresh])
  return {
    runtime,
    snapshot: result?.key === source ? result.snapshot : undefined,
    pending,
    refresh,
    minutes,
    setMinutes: (next: number) => {
      if (Number.isInteger(next) && next >= 1 && next <= 60) {
        localStorage.setItem('provider.refreshMinutes', String(next))
        setMinutes(next)
      }
    },
  }
}
export type ProviderView = ReturnType<typeof useProviderUsage>
export function ProviderDetails({
  view,
  model,
  usage,
  total,
  openCenter,
}: {
  view: ProviderView
  model: string
  usage?: Usage
  total?: Usage
  openCenter?: () => void
}) {
  const { snapshot, refresh, pending, minutes, setMinutes } = view
  const [now, setNow] = useState(Date.now)
  const quota = snapshot?.data?.kind === 'antigravity' ? snapshot.data.groups : undefined
  useEffect(() => {
    if (!quota) return
    const timer = setInterval(() => {
      if (!document.hidden) setNow(Date.now())
    }, 60_000)
    return () => clearInterval(timer)
  }, [quota])
  const countdown = (reset?: number) => {
    if (reset === undefined) return 'Reset unavailable'
    const mins = Math.ceil((reset - now) / 60_000)
    return mins <= 0
      ? 'Reset due · refresh for latest quota'
      : `Reset in ${Math.floor(mins / 60)}h ${mins % 60}m`
  }
  return (
    <div className="providerDetails">
      <header>
        <strong>
          {snapshot?.kind === 'vilao'
            ? 'Vilao AI'
            : view.runtime === 'agy'
              ? 'Antigravity usage'
              : 'Claude Code usage'}
        </strong>
        <button title="Refresh provider status" disabled={pending} onClick={() => void refresh(true)}>
          <RefreshCw /> {pending ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>
      <small className="truncate" title={model}>
        Model · {model || 'Unavailable'}
      </small>
      {view.runtime === 'agy' ? (
        <>
          <div>Subscription plan · Unavailable</div>
          {quota?.length ? (
            quota.map((group, index) => (
              <section key={index}>
                <b>{group.name}</b>
                <small>{group.description}</small>
                {group.buckets.map((bucket, i) => (
                  <div className="quotaBucket" key={i}>
                    <label>
                      {bucket.name} · {number(bucket.remaining * 100)}% remaining
                    </label>
                    <progress value={bucket.remaining} max={1} />
                    <small title={bucket.reset ? new Date(bucket.reset).toLocaleString() : undefined}>
                      {countdown(bucket.reset)}
                    </small>
                  </div>
                ))}
              </section>
            ))
          ) : (
            <p>Quota · Unavailable</p>
          )}
        </>
      ) : (
        <>
          {snapshot?.kind === 'vilao' && (
            <div className="balanceAmount">
              Account balance · {snapshot.data?.kind === 'vilao' ? vnd(snapshot.data.balance) : 'Unavailable'}
            </div>
          )}
          <dl>
            <dt>Session input</dt>
            <dd>{number(total?.input)}</dd>
            <dt>Session output</dt>
            <dd>{number(total?.output)}</dd>
            <dt>Cache read</dt>
            <dd>{number(total?.cacheRead)}</dd>
            <dt>Cache creation</dt>
            <dd>{number(total?.cacheWrite)}</dd>
            <dt>Native cost estimate</dt>
            <dd>
              {usage?.cost === undefined
                ? 'Unavailable'
                : usage.cost.toLocaleString(undefined, { maximumFractionDigits: 6 }) + ' USD'}
            </dd>
          </dl>
          {usage?.costScope && <small>{usage.costScope}</small>}
        </>
      )}
      <small role="status">
        {snapshot?.updated ? 'Last refresh · ' + date(snapshot.updated) : 'No verified refresh'}
        {snapshot?.stale ? ' · Stale' : ''}
      </small>
      {snapshot?.issue && <small role="alert">{snapshot.issue}</small>}
      <footer>
        <label>
          Refresh every{' '}
          <select
            aria-label="Provider refresh interval"
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
          >
            {[...new Set([1, 5, 10, 15, 30, 60, minutes])]
              .sort((a, b) => a - b)
              .map((n) => (
                <option key={n} value={n}>
                  {n} min
                </option>
              ))}
          </select>
        </label>
        {openCenter && <button onClick={openCenter}>Usage Center</button>}
      </footer>
    </div>
  )
}
export function ProviderIndicator({
  runtime,
  view,
  model,
  usage,
  total,
  openCenter,
}: {
  runtime: 'claude' | 'agy'
  view: ProviderView
  model: string
  usage?: Usage
  total?: Usage
  openCenter: () => void
}) {
  const dropdown = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (dropdown.current?.open && !dropdown.current.contains(e.target as Node))
        dropdown.current.open = false
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape' || !dropdown.current?.open) return
      e.stopPropagation()
      dropdown.current.open = false
      dropdown.current.querySelector('summary')?.focus()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape, true)
    }
  }, [])
  useEffect(() => {
    if (dropdown.current) dropdown.current.open = false
  }, [runtime])
  const { snapshot } = view
  const data = snapshot?.data
  const nativeTokens = [total?.input, total?.output, total?.cacheRead, total?.cacheWrite]
  const count = nativeTokens.every((n) => n !== undefined)
    ? nativeTokens.reduce<number>((sum, n) => sum + n!, 0)
    : undefined
  const group =
    data?.kind === 'antigravity'
      ? data.groups.find((group) => {
          const match = group.description.match(/^Models within this group:\s*(.+)$/i)
          return match?.[1]
            .split(',')
            .some((name) => name.trim().toLowerCase() === model.trim().toLowerCase())
        })
      : undefined
  const bucket = group?.buckets.reduce<QuotaGroup['buckets'][number] | undefined>(
    (lowest, bucket) => (!lowest || bucket.remaining < lowest.remaining ? bucket : lowest),
    undefined,
  )
  const resetMinutes = bucket?.reset ? Math.ceil((bucket.reset - Date.now()) / 60_000) : undefined
  const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 })
  return (
    <details
      ref={dropdown}
      className="providerMenu"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && dropdown.current?.open) {
          e.stopPropagation()
          dropdown.current.open = false
          dropdown.current.querySelector('summary')?.focus()
        }
      }}
    >
      <summary
        role="button"
        title="Provider usage"
        aria-label={runtime === 'agy' ? 'Antigravity usage' : 'Claude Code provider usage'}
      >
        {data?.kind === 'vilao'
          ? vnd(data.balance)
          : runtime === 'agy'
            ? data?.kind === 'antigravity'
              ? bucket
                ? 'Quota ' + number(bucket.remaining * 100) + '%'
                : 'Quota'
              : 'Quota unavailable'
            : 'Usage'}
        {snapshot?.stale && <small>Stale</small>}
        {resetMinutes !== undefined && resetMinutes > 0 && (
          <span className="providerTokens">
            Reset {Math.floor(resetMinutes / 60)}h {resetMinutes % 60}m
          </span>
        )}
        {runtime === 'claude' && count !== undefined && (
          <span className="providerTokens">{compact.format(count)} tokens</span>
        )}
        <ChevronDown />
      </summary>
      <ProviderDetails
        view={view}
        model={model}
        usage={usage}
        total={total}
        openCenter={() => {
          if (dropdown.current) dropdown.current.open = false
          openCenter()
        }}
      />
    </details>
  )
}
