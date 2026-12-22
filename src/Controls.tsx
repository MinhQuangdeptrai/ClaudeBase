import { useState } from 'react'
import { Check, CornerDownLeft, SquareTerminal, Zap } from 'lucide-react'
import type { Catalog } from './catalog'
import type { Effort } from './shared'
export function Models({ data, model, pick }: { data: Catalog; model: string; pick: (s: string) => void }) {
  const [filter, set] = useState('')
  return (
    <>
      <p>Choose the CLI default or select a model ID. An override stays selected until you change it.</p>
      <button className="option" onClick={() => pick('')}>
        <b>CLI default {!model && <Check />}</b>
        <small>{data.model || 'Resolved at launch'}</small>
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (filter.trim()) pick(filter.trim())
        }}
      >
        <input
          autoFocus
          placeholder="Filter or enter an exact model ID"
          value={filter}
          onChange={(e) => set(e.target.value)}
        />
        <button disabled={!filter.trim()} className="primary">
          Use ID
        </button>
      </form>
      {data.models
        .filter((m) => (m.id + ' ' + m.name).toLowerCase().includes(filter.trim().toLowerCase()))
        .map((m) => (
          <button className="option modelitem" key={m.id} onClick={() => pick(m.id)}>
            <b>
              {m.id}
              {m.id === model && <Check />}
            </b>
            {m.name !== m.id && <small>{m.name}</small>}
          </button>
        ))}
      {data.note && <p>{data.note}</p>}
    </>
  )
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
