import type { CSSProperties, ReactNode } from 'react'
const colors = [
  'var(--dim)',
  'var(--bad)',
  'var(--good)',
  '#c3994c',
  '#689ae1',
  'var(--purple)',
  '#4aa7ab',
  'var(--text)',
]
// Accept only simple SGR styling. Preserve cursor controls, OSC and unknown
// sequences as inert text. Never forward them to a live terminal.
export function TerminalText({ text }: { text: string }) {
  const plain = <pre className="raw">{text}</pre>
  if (text.length > 128 * 1024 || !text.includes('\x1b')) return plain
  const parts: ReactNode[] = []
  let start = 0,
    style: CSSProperties = {}
  for (const m of text.matchAll(/\x1b\[([\d;]{0,48})m/g)) {
    if (parts.length > 2000 || text.slice(start, m.index).includes('\x1b')) return plain
    parts.push(
      <span key={start} style={{ ...style }}>
        {text.slice(start, m.index)}
      </span>,
    )
    for (const code of m[1].split(';').map(Number)) {
      if (!code) style = {}
      else if (code === 1 || code === 22) style.fontWeight = code === 1 ? 700 : 400
      else if (code === 3 || code === 23) style.fontStyle = code === 3 ? 'italic' : 'normal'
      else if (code === 4 || code === 24) style.textDecoration = code === 4 ? 'underline' : 'none'
      else if (code === 39) delete style.color
      else if ((code >= 30 && code <= 37) || (code >= 90 && code <= 97)) style.color = colors[code % 10]
      else return plain
    }
    start = m.index + m[0].length
  }
  if (text.slice(start).includes('\x1b')) return plain
  return (
    <pre className="raw">
      {parts}
      <span style={style}>{text.slice(start)}</span>
    </pre>
  )
}
