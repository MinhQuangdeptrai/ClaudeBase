import { useState, useRef, useEffect } from 'react'
import { Check, CornerDownLeft, SquareTerminal, Zap } from 'lucide-react'
import type { Catalog } from './catalog'
import type { Effort } from './shared'
export function Models({ data, model, pick }: { data: Catalog; model: string; pick: (s: string) => void }) {
  const [filter, set] = useState('')
  const [focus, move] = useState(-1)
  const list = useRef<HTMLDivElement>(null)
  const query = filter.trim()
  const custom = model && !data.models.some((m) => m.id === model) ? [{ id: model, name: model }] : []
  const rows = [{ id: '', name: 'CLI default' }, ...custom, ...data.models.filter((m) => m.id)].filter(
    (m) => !query || (m.id + ' ' + m.name).toLowerCase().includes(query.toLowerCase()),
  )
  useEffect(() => {
    list.current?.children[focus]?.scrollIntoView({ block: 'nearest' })
  }, [focus])
  return (
    <div className="modelChoices">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (focus >= 0 && rows[focus]) pick(rows[focus].id)
          else if (query) pick(query)
        }}
      >
        <input
          autoFocus
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls="modelList"
          aria-activedescendant={focus >= 0 ? 'model-' + focus : undefined}
          placeholder="Filter or enter an exact model ID"
          aria-label="Find a model"
          value={filter}
          onChange={(e) => {
            set(e.target.value)
            move(-1)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              if (rows.length)
                move(
                  e.key === 'ArrowDown'
                    ? (focus + 1) % rows.length
                    : focus <= 0
                      ? rows.length - 1
                      : focus - 1,
                )
            }
          }}
        />
        {query && (
          <button type="button" onClick={() => pick(query)}>
            Use ID
          </button>
        )}
      </form>
      <div role="listbox" id="modelList" ref={list}>
        {rows.map((m, i) => (
          <button
            type="button"
            id={'model-' + i}
            role="option"
            aria-selected={m.id === model}
            className={'option modelitem ' + (focus === i ? 'hover' : '')}
            key={m.id}
            onClick={() => pick(m.id)}
            title={m.id || data.model}
          >
            <b>
              {m.id ? (m.name !== m.id && m.name.length < 32 ? m.name : shortModel(m.id)) : m.name}
              {m.id === model && <Check />}
            </b>
            <small className="truncate">{m.id || data.model || 'Resolved at launch'}</small>
          </button>
        ))}
      </div>
      {data.note && <p>{data.note}</p>}
    </div>
  )
}
export function shortModel(id: string) {
  return id
    .split('/')
    .at(-1)!
    .replace(/^claude-/, '')
    .replace(/-\d{4,8}$/, '')
}
export function Efforts({
  checking,
  adaptive,
  thinking,
  think,
  levels,
  locked,
  effort,
  ultra,
  apply,
}: {
  checking: boolean
  adaptive?: boolean
  thinking?: 'adaptive' | 'disabled'
  think: (mode?: 'adaptive' | 'disabled') => void
  levels?: Effort[]
  locked?: boolean
  effort?: Effort
  ultra?: boolean
  apply: (v?: Effort, u?: boolean) => void
}) {
  const set = (v?: Effort) => apply(v, ultra)
  const stops = [undefined, ...((!locked && levels) || [])]
  const index = Math.max(0, stops.indexOf(effort))
  const label = stops[index] ?? 'Default'
  const max = stops.length - 1
  return (
    <>
      <section className="effortControl">
        <small>Effort</small>
        <output htmlFor="effortLevel">{locked ? 'Managed by Claude Code' : label}</output>
        {!checking && max > 0 ? (
          <div className="effortScale">
            <div className="effortTrack">
              <i style={{ width: (index / max) * 100 + '%' }} />
              {stops.map((level, i) => (
                <button
                  key={level ?? 'default'}
                  type="button"
                  tabIndex={-1}
                  aria-pressed={index === i}
                  className={i <= index ? 'reached' : ''}
                  style={{ left: (i / max) * 100 + '%' }}
                  onClick={() => set(level)}
                >
                  {level ?? 'Default'}
                </button>
              ))}
            </div>
            <input
              id="effortLevel"
              type="range"
              aria-label="Effort level"
              min={0}
              max={max}
              step={1}
              value={index}
              aria-valuetext={label}
              onChange={(event) => set(stops[event.target.valueAsNumber])}
            />
          </div>
        ) : (
          <p>
            {checking
              ? 'Checking levels with Claude Code…'
              : locked
                ? 'Your organization sets the effort level.'
                : levels
                  ? 'This model reports no adjustable effort levels.'
                  : 'No levels reported for this model. Use /effort status in Claude Code to check.'}
          </p>
        )}
      </section>
      {adaptive && (
        <label className="thinkingLine">
          Thinking
          <select
            aria-label="Thinking"
            value={thinking || ''}
            onChange={(ev) => think((ev.target.value || undefined) as typeof thinking)}
          >
            <option value="">Default</option>
            <option value="adaptive">Adaptive</option>
            <option value="disabled">Off</option>
          </select>
        </label>
      )}
      <div
        className="ultraLine"
        title="Applies to the next turn. Requires workflows and xhigh support. May increase token usage."
      >
        <Zap /> Ultracode
        <button className="reset" onClick={() => apply(effort, undefined)} disabled={ultra === undefined}>
          {ultra === undefined ? 'Default' : 'Reset'}
        </button>
        <button
          role="switch"
          aria-label="Ultracode"
          aria-checked={!!ultra}
          className="switch"
          disabled={checking || (!ultra && !levels?.includes('xhigh'))}
          onClick={() => apply(effort, !ultra)}
        />
      </div>
    </>
  )
}
export function CommandList({
  data,
  skills,
  pick,
}: {
  data: Catalog
  skills: string[]
  pick: (s: string, terminal: boolean) => void
}) {
  const [filter, set] = useState('')
  const [scope, tab] = useState('All')
  const items = new Map(data.commands.map((c) => [c.name, c]))
  for (const s of skills)
    if (!items.has(s)) items.set(s, { name: s, description: 'Claude Code skill', terminal: false })
  const needle = filter.trim().replace(/^\//, '').toLowerCase()
  const matches = [...items.values()].filter(
    (c) =>
      (scope === 'All' || (scope === 'Terminal') === c.terminal) &&
      (c.name + ' ' + c.description).toLowerCase().includes(needle),
  )
  return (
    <>
      <p>
        Insert a command in the prompt or open Claude Code in the terminal. Review it before pressing Enter.
      </p>
      <input
        autoFocus
        placeholder="Filter commands and skills"
        value={filter}
        onChange={(e) => set(e.target.value)}
      />
      <div className="choices">
        {['All', 'Chat', 'Terminal'].map((t) => (
          <button key={t} className={t === scope ? 'selected' : ''} onClick={() => tab(t)}>
            {t}
          </button>
        ))}
        <small>{matches.length} results</small>
      </div>
      {data.note && <p>{data.note}</p>}
      <div className="commandList">
        {matches.map((c) => (
          <button
            className="option"
            title={c.description}
            key={c.name}
            onClick={() => pick(c.name, c.terminal)}
          >
            <b>
              /{c.name}
              {c.terminal ? <SquareTerminal /> : <CornerDownLeft />}
            </b>
            {c.description && <small>{c.description}</small>}
          </button>
        ))}
      </div>
    </>
  )
}
