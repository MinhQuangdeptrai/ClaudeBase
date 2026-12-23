import { useState, useRef, useEffect, useId } from 'react'
import { Check, CornerDownLeft, SquareTerminal, Zap } from 'lucide-react'
import { ModelMark } from './RuntimeSelector'
import type { Catalog } from './catalog'
import type { Effort } from './shared'
export function Models({
  data,
  model,
  pick,
  allowCustom = true,
}: {
  data: Catalog
  model: string
  pick: (s: string) => void
  allowCustom?: boolean
}) {
  const listId = useId()
  const [filter, set] = useState('')
  const [focus, move] = useState(-1)
  const list = useRef<HTMLDivElement>(null)
  const query = filter.trim()
  const custom =
    allowCustom && model && !data.models.some((m) => m.id === model) ? [{ id: model, name: model }] : []
  const rows = [
    ...(allowCustom ? [{ id: '', name: 'CLI default' }] : []),
    ...custom,
    ...data.models.filter((m) => m.id),
  ].filter((m) => !query || (m.id + ' ' + m.name).toLowerCase().includes(query.toLowerCase()))
  useEffect(() => {
    list.current?.children[focus]?.scrollIntoView({ block: 'nearest' })
  }, [focus])
  return (
    <div className="modelChoices">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (focus >= 0 && rows[focus]) pick(rows[focus].id)
          else if (query && allowCustom) pick(query)
          else if (rows.length === 1) pick(rows[0].id)
        }}
      >
        <input
          autoFocus
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={focus >= 0 ? listId + '-' + focus : undefined}
          placeholder={allowCustom ? 'Filter or enter an exact model ID' : 'Search discovered models'}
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
        {query && allowCustom && (
          <button type="button" onClick={() => pick(query)}>
            Use ID
          </button>
        )}
      </form>
      <div role="listbox" id={listId} ref={list}>
        {rows.map((m, i) => (
          <button
            type="button"
            id={listId + '-' + i}
            role="option"
            aria-selected={m.id === model}
            className={'option modelitem ' + (focus === i ? 'hover' : '')}
            key={m.id}
            onClick={() => pick(m.id)}
            title={m.id || data.model}
          >
            <b>
              <ModelMark value={m.id} />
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
export function EffortSlider({
  steps,
  value,
  disabled,
  fallback,
  apply,
}: {
  steps: { value: string; name: string }[]
  value: string
  disabled?: boolean
  fallback: string
  apply: (value: string) => void
}) {
  const input = useId()
  const pending = useRef<number | undefined>(undefined)
  const [preview, setPreview] = useState<number>()
  const index =
    preview ??
    Math.max(
      0,
      steps.findIndex((step) => step.value === value),
    )
  const label = steps[index]?.name || 'Effort unavailable'
  const max = steps.length - 1
  const finish = (commit: boolean) => {
    const target = pending.current
    pending.current = undefined
    setPreview(undefined)
    if (commit && target !== undefined && steps[target] && steps[target].value !== value)
      apply(steps[target].value)
  }
  return (
    <section className="effortControl">
      <small>Effort</small>
      <output htmlFor={input}>{label}</output>
      {!disabled && max > 0 ? (
        <div className="effortScale">
          <div className="effortTrack">
            <i style={{ width: (index / max) * 100 + '%' }} />
            {steps.map((step, i) => (
              <button
                key={step.value}
                type="button"
                tabIndex={-1}
                aria-pressed={index === i}
                className={i <= index ? 'reached' : ''}
                style={{ left: (i / max) * 100 + '%' }}
                onClick={() => apply(step.value)}
              >
                {step.name}
              </button>
            ))}
          </div>
          <input
            id={input}
            type="range"
            aria-label="Effort level"
            min={0}
            max={max}
            step={1}
            value={index}
            aria-valuetext={label}
            onPointerDown={(e) => {
              pending.current = index
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerUp={() => finish(true)}
            onPointerCancel={() => finish(false)}
            onLostPointerCapture={() => finish(false)}
            onChange={(e) => {
              const next = e.target.valueAsNumber
              if (pending.current !== undefined) {
                pending.current = next
                setPreview(next)
              } else if (steps[next]) apply(steps[next].value)
            }}
          />
        </div>
      ) : (
        <p>{fallback}</p>
      )}
    </section>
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
  const steps = [
    { value: '', name: 'Default' },
    ...((!locked && levels) || []).map((value) => ({ value, name: value })),
  ]
  return (
    <>
      <EffortSlider
        steps={steps}
        value={effort || ''}
        disabled={checking}
        fallback={
          checking
            ? 'Checking levels with Claude Code…'
            : locked
              ? 'Your organization sets the effort level.'
              : levels
                ? 'This model reports no adjustable effort levels.'
                : 'No levels reported for this model. Use /effort status in Claude Code to check.'
        }
        apply={(value) => apply((value || undefined) as Effort | undefined, ultra)}
      />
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
