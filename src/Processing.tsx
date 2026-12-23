import { useState, useEffect } from 'react'
import type { Chat } from './state'
import type { Usage } from './shared'
export function Progress({ chat }: { chat: Chat }) {
  const [now, tick] = useState(Date.now)
  const paused =
    !!chat.agyPermission || chat.approvals.length > 0 || chat.status === 'stopping' || chat.waiting
  const start = chat.turn?.started
  useEffect(() => {
    if (paused || !start) return
    const timer = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [paused, start])

  const phase =
    chat.status === 'stopping'
      ? 'Stopping…'
      : paused
        ? chat.approvals[0]?.tool === 'AskUserQuestion'
          ? 'Waiting for your answer'
          : 'Waiting for permission'
        : !start
          ? chat.runtime === 'agy'
            ? 'Starting Antigravity'
            : 'Starting Claude Code'
          : chat.turn?.tool
            ? chat.turn.tool.name.startsWith('mcp__')
              ? 'Using MCP'
              : chat.turn.tool.name
            : chat.timing?.delta != null
              ? 'Responding'
              : 'Processing'
  return (
    <div className={'working ' + (chat.confirmedUltra ? 'ultra' : '')}>
      {!paused && (
        <span className="pulse" aria-hidden="true">
          ✳
        </span>
      )}
      <span className="truncate">{phase}</span>
      {start && !paused && <small>{Math.max(0, Math.floor((now - start) / 1000))}s</small>}
    </div>
  )
}
const concise = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const fmt = (n?: number) => (n === undefined ? '—' : concise.format(n).toLowerCase())
export function usageDetail(total?: Usage) {
  return (
    (['input', 'output', 'cacheRead', 'cacheWrite'] as const)
      .map(
        (k, i) =>
          ['Input', 'Output', 'Cache read', 'Cache write'][i] +
          ' · ' +
          (total?.[k]?.toLocaleString() ?? 'Unavailable'),
      )
      .join('\n') +
    '\nLast CLI cost report · ' +
    (total?.cost != null ? '$' + total.cost.toFixed(5) : 'Unavailable')
  )
}
export function Tokens({ total, open }: { total?: Usage; open: () => void }) {
  return (
    <button
      onClick={open}
      className="tokens"
      title={'Usage Center\n' + usageDetail(total)}
      aria-label="Usage Center"
    >
      ↓ {fmt(total?.input)} <i /> ↑ {fmt(total?.output)}
    </button>
  )
}
