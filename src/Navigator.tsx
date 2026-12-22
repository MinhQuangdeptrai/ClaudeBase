import { useLayoutEffect, useState, type RefObject } from 'react'
import { Copy, X, Link2, Folder, FileText, Globe } from 'lucide-react'
import type { Chat } from './state'
export function references(text: string) {
  if (/^\/[\w-]+$/.test(text.trim())) return []
  const found =
    text.match(
      /https?:\/\/[^\s<>"']+|(?:localhost|127\.0\.0\.1):\d+(?:\/[^\s<>"']*)?|[a-z]:[\\/][^\r\n"<>|?*]+|(?:\.\.?[\\/]|\/)[\w.-]+(?:[\\/][\w.-]+)*/gi,
    ) || []
  return [...new Set(found.map((v) => v.trim()))].slice(0, 32).map((raw) => {
    const local = /^(localhost|127\.0\.0\.1):/i.test(raw)
    if (local) return { raw, label: raw, Icon: Globe }
    if (!/^https?:/i.test(raw)) {
      const name = raw.split(/[\\/]/).filter(Boolean).at(-1) || raw
      const dir = /[\\/]$/.test(raw) || !name.includes('.')
      return { raw, label: name, Icon: dir ? Folder : FileText }
    }
    try {
      const url = new URL(raw)
      if (/^(www\.)?github\.com$/.test(url.hostname)) {
        const [owner, repo, kind, id, ...rest] = url.pathname.split('/').filter(Boolean)
        if (owner === 'topics' && repo) return { raw, label: 'GitHub Topic · ' + repo, Icon: Link2 }
        if (owner && repo) {
          const label =
            kind === 'issues' && id
              ? 'Issue · ' + repo + ' #' + id
              : kind === 'pull' && id
                ? 'Pull request · ' + repo + ' #' + id
                : kind === 'blob'
                  ? 'GitHub File · ' + rest.at(-1)
                  : !kind
                    ? 'Repository · ' + owner + '/' + repo
                    : url.host + url.pathname
          return { raw, label, Icon: Link2 }
        }
      }
      return { raw, label: url.host + url.pathname, Icon: Globe }
    } catch {
      return { raw, label: raw, Icon: Link2 }
    }
  })
}
export function Chips({ chat, paint }: { chat: Chat; paint: () => void }) {
  const [menu, show] = useState('')
  const refs = references(chat.draft).filter((x) => !chat.plain?.includes(x.raw))
  if (!refs.length) return null
  return (
    <div className="refs">
      {refs.map(({ raw, label, Icon }) => (
        <div
          key={raw}
          title={raw}
          onContextMenu={(e) => {
            e.preventDefault()
            show(menu === raw ? '' : raw)
          }}
        >
          <button
            title="Keep as plain text"
            onClick={() => {
              chat.plain = [...(chat.plain || []), raw]
              paint()
            }}
          >
            <Icon />
            <span className="truncate">{label}</span>
          </button>
          <button title="Copy reference" onClick={() => window.base.copyText(raw)}>
            <Copy />
          </button>
          <button
            title="Remove reference"
            onClick={() => {
              chat.draft = chat.draft.replaceAll(raw, '')
              paint()
            }}
          >
            <X />
          </button>
          {menu === raw && (
            <button
              onClick={() => {
                chat.plain = [...(chat.plain || []), raw]
                show('')
                paint()
              }}
            >
              Keep plain text
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
export function Navigator({ chat, scroll }: { chat: Chat; scroll: RefObject<HTMLDivElement | null> }) {
  const [rows, set] = useState<HTMLElement[]>([]),
    [at, mark] = useState(0)
  useLayoutEffect(() => {
    const view = scroll.current
    if (!view) return
    const rows = Array.from(view.querySelectorAll<HTMLElement>('.turnGroup'))
    set(rows)
    let frame = 0
    const update = () => {
      frame = 0
      const y = view.getBoundingClientRect().top + view.clientHeight * 0.42
      let lo = 0,
        hi = rows.length
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (rows[mid].getBoundingClientRect().top <= y) lo = mid + 1
        else hi = mid
      }
      mark(Math.max(0, lo - 1))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(view)
    if (view.firstElementChild) observer.observe(view.firstElementChild)
    view.addEventListener('scroll', schedule)
    schedule()
    return () => {
      observer.disconnect()
      view.removeEventListener('scroll', schedule)
      cancelAnimationFrame(frame)
    }
  }, [chat, chat.entries, chat.entries.length, chat.status])
  const step = Math.max(1, Math.ceil(rows.length / 100))
  if (rows.length < 2) return null
  return (
    <div className="navigator" aria-label="Conversation navigator">
      {rows.map((node, i) => {
        if (i % step && i !== rows.length - 1) return null
        const title = (node.querySelector('.bubble') || node).textContent?.trim().slice(0, 145)
        return (
          <button
            key={i}
            data-state={node.dataset.state}
            data-preview={title}
            aria-label={'Jump to turn ' + (i + 1)}
            aria-current={at >= i && at < i + step}
            onClick={() => node.scrollIntoView({ block: 'start' })}
          >
            <i />
          </button>
        )
      })}
    </div>
  )
}
