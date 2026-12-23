import { ChevronDown, Orbit, Sparkles } from 'lucide-react'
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
  const Icon = active ? Orbit : Sparkles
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
        aria-label={'Runtime · ' + (active ? 'AGY' : 'Claude Code')}
        aria-disabled={disabled}
        onClick={(e) => {
          if (disabled) e.preventDefault()
        }}
      >
        <Icon />
        <span>{active ? 'AGY' : 'Claude Code'}</span>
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
          <Sparkles /> Claude Code
        </button>
        <button
          type="button"
          aria-current={active}
          onClick={() => {
            menu.current!.open = false
            select('agy')
          }}
        >
          <Orbit /> Antigravity
        </button>
      </div>
    </details>
  )
}
