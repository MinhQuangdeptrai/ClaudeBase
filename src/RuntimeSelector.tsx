import { ChevronDown, Layers } from 'lucide-react'
import { useRef } from 'react'

export function RuntimeSelector({
  runtime,
  select,
  disabled = false,
}: {
  runtime: 'claude' | 'agy'
  select: (runtime: 'claude' | 'agy') => void
  disabled?: boolean
}) {
  const menu = useRef<HTMLDetailsElement>(null)
  const active = runtime === 'agy'
  return (
    <details
      className="runtimePicker"
      ref={menu}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !menu.current?.open) return
        e.stopPropagation()
        menu.current.open = false
        menu.current.querySelector('summary')?.focus()
      }}
    >
      <summary
        title="Runtime"
        role="button"
        aria-label={'Runtime · ' + (active ? 'Antigravity' : 'Claude Code')}
        aria-disabled={disabled}
        onClick={(e) => {
          if (disabled) e.preventDefault()
        }}
      >
        <RuntimeMark runtime={runtime} />
        <span>{active ? 'Antigravity' : 'Claude Code'}</span>
        <ChevronDown />
      </summary>
      <div aria-label="Chat runtimes">
        <button
          type="button"
          aria-current={!active}
          onClick={() => {
            menu.current!.open = false
            select('claude')
          }}
        >
          <RuntimeMark runtime="claude" /> Claude Code
        </button>
        <button
          type="button"
          aria-current={active}
          onClick={() => {
            menu.current!.open = false
            select('agy')
          }}
        >
          <RuntimeMark runtime="agy" /> Antigravity
        </button>
      </div>
    </details>
  )
}

export function RuntimeMark({ runtime }: { runtime: 'claude' | 'agy' }) {
  return <i aria-hidden className="runtimeDot" data-runtime-mark={runtime} />
}
export function ModelMark({ value }: { value: string }) {
  const family = /gemini/i.test(value)
    ? 'Gemini'
    : /claude|sonnet|opus|haiku/i.test(value)
      ? 'Claude'
      : /deepseek/i.test(value)
        ? 'DeepSeek'
        : undefined
  return family ? (
    <span className="modelMonogram" aria-hidden title={family}>
      {family[0]}
    </span>
  ) : (
    <Layers aria-hidden />
  )
}
