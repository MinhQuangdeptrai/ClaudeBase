import { useEffect, useState } from 'react'
import { Workflow } from 'lucide-react'
import type { Chat } from './state'
import type { AgentInfo, Entry } from './shared'

function AgentRow({
  agent,
  rows,
  session,
  parent,
}: {
  agent: AgentInfo
  rows: Entry[]
  session: string
  parent: string
}) {
  const [tab, select] = useState<'Transcript' | 'Tools' | 'Output'>('Transcript')
  const [open, show] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [now, tick] = useState(Date.now())
  const running = agent.status === 'running'
  useEffect(() => {
    if (!open || !running) return
    const timer = setInterval(() => {
      if (!document.hidden) tick(Date.now())
    }, 1000)
    return () => clearInterval(timer)
  }, [open, running])
  const elapsed = agent.duration ?? (running && open ? Math.max(0, now - agent.at) : undefined)
  const tools = rows.filter((row) => row.kind === 'tool' || row.kind === 'result')
  const shown =
    tab === 'Tools' ? tools : rows.filter((row) => row.kind === 'assistant' || row.kind === 'notice')
  return (
    <details className="agent" data-status={agent.status} onToggle={(e) => show(e.currentTarget.open)}>
      <summary>
        <Workflow />
        <b className="truncate">{agent.name || agent.role || agent.id}</b>
        <span className="truncate" title={agent.description}>
          {agent.description}
        </span>
        <small>
          {agent.status}
          {elapsed === undefined ? '' : ' · ' + Math.floor(elapsed / 1000) + ' s'}
        </small>
      </summary>
      {open && (
        <div>
          <small title={session}>Session · {parent}</small>
          <small>
            ID · {agent.id}
            {agent.parentAgent ? ' · Parent agent ' + agent.parentAgent : ''}
          </small>
          {(agent.role || agent.model) && (
            <small>{[agent.role, agent.model].filter(Boolean).join(' · ')}</small>
          )}
          <p>{agent.prompt || agent.description}</p>
          {agent.last && running && <small>{agent.last}</small>}
          <nav aria-label="Agent details">
            {(['Transcript', 'Tools', 'Output'] as const).map((view) => (
              <button key={view} aria-pressed={tab === view} onClick={() => select(view)}>
                {view}
                {view === 'Tools' ? ' (' + tools.filter((entry) => entry.kind === 'tool').length + ')' : ''}
              </button>
            ))}
          </nav>
          {tab === 'Output' ? (
            agent.result ? (
              <pre>{agent.result}</pre>
            ) : (
              <small>Claude Code has not reported final output.</small>
            )
          ) : shown.length ? (
            shown.map((entry, i) => (
              <details key={entry.uuid || entry.toolId + ':' + entry.kind + ':' + i}>
                <summary>
                  {entry.kind === 'result'
                    ? entry.failed
                      ? 'Tool error'
                      : 'Tool result'
                    : entry.tool || 'Agent message'}
                </summary>
                <pre>{entry.text}</pre>
              </details>
            ))
          ) : (
            <small>No events reported in this view.</small>
          )}
          {running && (
            <button
              disabled={pending}
              onClick={async () => {
                setPending(true)
                setError('')
                try {
                  await window.base.stopAgent(session, agent.id)
                } catch (e) {
                  setError(String(e).split('Error: ').at(-1) || 'Claude Code could not stop this agent.')
                } finally {
                  setPending(false)
                }
              }}
            >
              Stop agent
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </details>
  )
}

export function AgentPanel({ chat }: { chat?: Chat }) {
  const agents = chat?.agents || []
  const running = agents.filter((a) => a.status === 'running').length
  const completed = agents.filter((a) => a.status === 'completed').length
  return (
    <section className="agentPanel">
      <header>
        <Workflow />
        <h3>Sub-agents</h3>
        <small>
          {running} running · {completed} completed
        </small>
      </header>
      {!agents.length && (
        <p>
          Ask Claude Code to delegate a task in chat. Live native agents for this session will appear here.
        </p>
      )}
      {chat &&
        agents.map((agent) => (
          <AgentRow
            key={chat.id + ':' + agent.id}
            agent={agent}
            session={chat.id}
            parent={chat.title}
            rows={chat.entries.filter((entry) =>
              entry.agentId ? entry.agentId === agent.id : !!agent.toolId && entry.parent === agent.toolId,
            )}
          />
        ))}
      <small>
        Use Claude Code chat to request delegation. Direct agent messaging is unavailable in this panel.
      </small>
    </section>
  )
}
