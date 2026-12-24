import type { DatabaseSync } from 'node:sqlite'
import type { Usage } from './shared'
import { safe } from './redact'
export type Price = {
  provider: string
  model: string
  currency: 'USD' | 'VND'
  input: number
  read: number
  create: number
  output: number
}
export type TurnMetrics = {
  model?: string
  effort?: string
  provider?: string
  memoryChars?: number
  handoffChars?: number
  swarmRequested?: true
}
export type UsageFilter = { from: number; to: number; scope?: { cwd: string; id: string }; before?: number }
export type UsageRow = TurnMetrics & {
  seq: number
  stamp: number
  runtime: 'claude' | 'agy'
  title: string
  conversation: string
  project: string
  status: string
  usage?: Usage
  estimated?: number
  currency?: Price['currency']
  legacy?: boolean
}
export function priceEstimate(usage: Usage | undefined, price?: Price): number | undefined {
  if (!price || !usage) return
  const values = [usage.input, usage.cacheRead, usage.cacheWrite, usage.output]
  if (values.some((value) => value == null || !Number.isFinite(value))) return
  return (
    values.reduce<number>(
      (total, value, index) => total + value! * [price.input, price.read, price.create, price.output][index],
      0,
    ) / 1_000_000
  )
}
function cleanLabel(label: string) {
  return safe(label)
    .replace(/[\u0000-\u001f]/g, ' ')
    .slice(0, 240)
}
export class Ledger {
  constructor(private db: DatabaseSync) {}
  prices() {
    return this.db.prepare('select * from prices order by provider,model').all() as unknown as Price[]
  }
  price(price: Price) {
    const { provider, model, currency, input, read, create, output } = price
    if (
      !/^[a-zA-Z0-9.-]{1,253}$/.test(provider) ||
      !/^[\w.:/\[\]-]{1,180}$/.test(model) ||
      safe(model) !== model ||
      !['USD', 'VND'].includes(currency) ||
      [input, read, create, output].some((n) => !Number.isFinite(n) || n < 0 || n > 1e12)
    )
      throw Error('Enter a provider label, exact model ID and nonnegative prices per million tokens.')
    this.db
      .prepare('insert or replace into prices values(?,?,?,?,?,?,?)')
      .run(provider, model, currency, input, read, create, output)
  }
  read(filter: UsageFilter, exportRows = false) {
    const limit = exportRows ? 50000 : 201
    const raw = this.db.prepare(`select t.seq,t.stamp,t.runtime,t.status,t.metrics,t.usage,
      length(t.context) chars,c.title,c.id conversation,c.cwd project,json_extract(t.data,'$[0].model') model
      from turns t join conversations c on c.uid=t.uid where t.origin like 'gui%' and t.stamp>=? and t.stamp<?
      and (? is null or (c.cwd=? and c.id=?)) ${exportRows ? '' : 'and t.seq<?'} order by t.seq desc limit ${limit}`)
    const args = [
      filter.from,
      filter.to,
      filter.scope?.id ?? null,
      filter.scope?.cwd ?? null,
      filter.scope?.id ?? null,
    ]
    const data = exportRows ? raw.all(...args) : raw.all(...args, filter.before ?? Number.MAX_SAFE_INTEGER)
    const prices = new Map(this.prices().map((price) => [price.provider + '\0' + price.model, price]))
    const rows: UsageRow[] = data.slice(0, exportRows ? limit : 200).map((row) => {
      const metrics: TurnMetrics = row.metrics ? JSON.parse(String(row.metrics)) : {}
      const usage: Usage | undefined = row.usage ? JSON.parse(String(row.usage)) : undefined
      const model = metrics.model || String(row.model || '')
      const price = prices.get(metrics.provider + '\0' + model)
      return {
        seq: Number(row.seq),
        stamp: Number(row.stamp),
        runtime: row.runtime as UsageRow['runtime'],
        status: String(row.status),
        title: cleanLabel(String(row.title)),
        project: String(row.project),
        conversation: String(row.conversation),
        legacy: !row.metrics,
        usage,
        model,
        ...metrics,
        handoffChars: metrics.handoffChars ?? Number(row.chars),
        estimated:
          usage?.roundTrips !== undefined && Object.keys(usage.models ?? {}).length <= 1
            ? priceEstimate(usage, price)
            : undefined,
        currency: price?.currency,
      }
    })
    if (exportRows && data.length === limit)
      throw Error('Narrow the date range to export fewer than 50,000 rows.')
    const totals = this.db
      .prepare(
        `select count(*) submissions,
      sum(json_extract(t.usage,'$.input')) input,sum(json_extract(t.usage,'$.output')) output,
      sum(json_extract(t.usage,'$.cacheRead')) cacheRead,sum(json_extract(t.usage,'$.cacheWrite')) cacheWrite,
      sum(json_extract(t.usage,'$.roundTrips')) roundTrips,count(json_extract(t.usage,'$.roundTrips')) requestCoverage,
      count(json_extract(t.usage,'$.input')) tokenCoverage
      from turns t join conversations c on c.uid=t.uid where t.origin like 'gui%' and t.stamp>=? and t.stamp<?
      and (? is null or (c.cwd=? and c.id=?))`,
      )
      .get(...args)!
    return {
      rows,
      totals,
      next: data.length > 200 ? rows.at(-1)!.seq : undefined,
      prices: [...prices.values()],
    }
  }
}
export function exportUsage(rows: UsageRow[], format: 'csv' | 'json') {
  const projects = new Map<string, number>()
  const conversations = new Map<string, number>()
  function number(map: Map<string, number>, key: string) {
    if (!map.has(key)) map.set(key, map.size + 1)
    return map.get(key)
  }
  const records = rows.map((row) => ({
    date: new Date(row.stamp).toISOString(),
    runtime: row.runtime,
    project: number(projects, row.project),
    conversation: number(conversations, row.conversation),
    model: cleanLabel(row.model || ''),
    effort: cleanLabel(row.effort || ''),
    status: row.status,
    input: row.usage?.input,
    output: row.usage?.output,
    cacheRead: row.usage?.cacheRead,
    cacheCreate: row.usage?.cacheWrite,
    mainRoundTrips: row.usage?.roundTrips,
    timeMs: row.usage?.duration,
    handoffChars: row.handoffChars,
    memoryChars: row.memoryChars,
    priceEstimate: row.estimated,
    currency: row.currency,
  }))
  if (format === 'json') return JSON.stringify(records, null, 2)
  if (!records.length) return ''
  const cell = (value: unknown) => {
    const text = String(value ?? '')
    return '"' + (/^\s*[=+\-@]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"'
  }
  return [
    Object.keys(records[0]).join(','),
    ...records.map((e) => Object.values(e).map(cell).join(',')),
  ].join('\r\n')
}
