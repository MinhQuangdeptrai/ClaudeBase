import { useEffect, useState, useRef } from 'react'
import type { Chat } from './state'
import type { Note, Scope, MemoryCommand } from './memory'
import './memory.css'
const api = window.base
type Snapshot = Awaited<ReturnType<typeof api.memory>>
export function MemoryPanel({ chat }: { chat: Chat }) {
  const [vault, configure] = useState<Awaited<ReturnType<typeof api.vault>>>()
  async function sync(cmd: import('./vault').VaultCommand) {
    try {
      configure(await api.vault(chat.cwd, cmd, chat.id))
      if (cmd.action === 'sync' || cmd.action === 'resolve') await send()
    } catch (e) {
      warn(String(e))
    }
  }
  useEffect(() => {
    void sync({ action: 'status' })
  }, [])
  const [data, set] = useState<Snapshot>()
  const [query, search] = useState('')
  const [body, edit] = useState('')
  const [record, select] = useState<Note>()
  const [scope, target] = useState<Scope>('project')
  const [err, warn] = useState('')
  const request = useRef(0)
  async function send(command: MemoryCommand = { action: 'list', query }) {
    const n = ++request.current
    try {
      const next = await api.memory(chat.cwd, chat.id, command)
      if (n !== request.current) return
      set(next)
      warn('')
      if (command.action !== 'list') {
        window.dispatchEvent(new Event('memory-update'))
        search('')
      }
      if (command.action === 'save' || command.action === 'delete') {
        select(undefined)
        edit('')
      }
    } catch (e) {
      warn(String(e))
    }
  }
  useEffect(() => {
    const t = setTimeout(() => void send(), 150)
    return () => clearTimeout(t)
  }, [query, chat.status])
  const opts = data?.options
  const save = (
    note?: Note,
    pinned = !!note?.pinned,
    excluded = !!note?.excluded,
    text = note?.body || body,
  ) =>
    send({
      action: 'save',
      id: note?.id,
      revision: note?.revision,
      body: text,
      pinned,
      excluded,
      scope: note?.scope || scope,
    })
  return (
    <section className="memoryPane">
      <header>
        <strong>Memory</strong>
        <button
          onClick={() => {
            void send()
            void sync({ action: 'status' })
          }}
        >
          Refresh
        </button>
      </header>
      {err && <p role="alert">{err}</p>}
      {opts && (
        <>
          <label>
            <input
              type="checkbox"
              checked={opts.share}
              onChange={(e) => send({ action: 'options', options: { ...opts, share: e.target.checked } })}
            />{' '}
            Share relevant notes with both providers in this project
          </label>
          <label>
            <input
              type="checkbox"
              checked={opts.capture}
              onChange={(e) => send({ action: 'options', options: { ...opts, capture: e.target.checked } })}
            />{' '}
            Save user requests as conversation notes
          </label>
          <label>
            Context budget{' '}
            <input
              type="number"
              min="1000"
              max="48000"
              key={opts.budget}
              defaultValue={opts.budget}
              onBlur={(e) =>
                send({ action: 'options', options: { ...opts, budget: Number(e.target.value) } })
              }
            />{' '}
            characters
          </label>
          <small>
            Switching sends recent updates to the next CLI on submit. Deleting notes cannot retract previous
            messages. Redaction is best effort.
          </small>
          <details>
            <summary>Context history · {data?.audits.length}</summary>
            {data?.audits.map((a) => (
              <details key={a.seq}>
                <summary>
                  #{a.seq} → {a.runtime === 'agy' ? 'Antigravity' : 'Claude Code'} · {a.status} · ~
                  {Math.ceil(a.context.length / 4)} tokens
                </summary>
                <small>
                  {new Date(a.stamp).toLocaleString()} · since #{a.cursor} · turn input{' '}
                  {a.usage ? (JSON.parse(a.usage)?.input ?? 'unreported') : 'unreported'}
                </small>
                <pre>{a.context}</pre>
              </details>
            ))}
          </details>
          <details>
            <summary>Obsidian · {vault ? 'Markdown sync' : 'Off'}</summary>
            <div className="vaultOptions">
              <button onClick={() => sync({ action: 'choose' })}>Choose vault…</button>
              <button onClick={() => sync({ action: 'dedicated' })}>Use profile folder</button>
              {vault && (
                <>
                  <pre>{vault.folder}</pre>
                  <small>Sync only notes. External edits to exported notes can change shared context.</small>
                  {(['global', 'project', 'conversation'] as const).map((scope) => {
                    const scopes = vault.scopes.split(',').filter(Boolean) as Scope[]
                    return (
                      <label key={scope}>
                        <input
                          type="checkbox"
                          checked={scopes.includes(scope)}
                          onChange={(e) =>
                            sync({
                              action: 'set',
                              auto: !!vault.auto,
                              scopes: e.target.checked
                                ? [...scopes, scope]
                                : scopes.filter((s) => s !== scope),
                            })
                          }
                        />
                        {scope}
                      </label>
                    )
                  })}
                  <label>
                    <input
                      type="checkbox"
                      checked={!!vault.auto}
                      onChange={(e) =>
                        sync({
                          action: 'set',
                          scopes: vault.scopes.split(',').filter(Boolean) as Scope[],
                          auto: e.target.checked,
                        })
                      }
                    />{' '}
                    Watch for local edits and sync automatically
                  </label>
                  <button onClick={() => sync({ action: 'sync' })}>Sync now</button>
                  <button onClick={() => sync({ action: 'disable' })}>Disconnect</button>
                  <pre>{vault.report}</pre>
                </>
              )}
            </div>
          </details>
          <hr />
          <input
            type="search"
            aria-label="Search memory"
            placeholder="Search notes…"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <header>
            <select
              value={scope}
              disabled={!!record}
              aria-label="Memory scope"
              onChange={(e) => target(e.target.value as Scope)}
            >
              <option value="global">Global</option>
              <option value="project">Project</option>
              <option value="conversation">Conversation</option>
            </select>
            {record && (
              <button
                onClick={() => {
                  edit('')
                  select(undefined)
                }}
              >
                Cancel
              </button>
            )}
            <button
              disabled={!body.trim()}
              onClick={() => save(record, !!record?.pinned, !!record?.excluded, body)}
            >
              {record ? 'Save changes' : 'Add note'}
            </button>
          </header>
          <textarea
            aria-label="Memory text"
            placeholder="Write a Markdown note…"
            value={body}
            onChange={(e) => edit(e.target.value)}
          />
          {data?.notes.map((n) => (
            <div className="memNote" key={n.id}>
              <small title={n.source}>
                {n.scope} · {n.origin} · {n.source.slice(0, 8)} · v{n.revision}
              </small>
              <pre>{n.body}</pre>
              {vault?.report.includes(n.id.slice(0, 8) + ' · Conflict') && (
                <details>
                  <summary>Resolve Markdown conflict</summary>
                  <small>Keep ClaudeBase saves the Markdown revision as a separate conflict file.</small>
                  <button
                    onClick={() =>
                      sync({ action: 'resolve', id: n.id, revision: n.revision, choice: 'local' })
                    }
                  >
                    Keep ClaudeBase
                  </button>
                  <button
                    onClick={() =>
                      sync({ action: 'resolve', id: n.id, revision: n.revision, choice: 'markdown' })
                    }
                  >
                    Use Markdown
                  </button>
                </details>
              )}
              <button aria-pressed={!!n.pinned} onClick={() => save(n, !n.pinned)}>
                {n.pinned ? 'Unpin' : 'Pin'}
              </button>
              <button aria-pressed={!!n.excluded} onClick={() => save(n, !!n.pinned, !n.excluded)}>
                {n.excluded ? 'Include' : 'Exclude'}
              </button>
              <button
                onClick={() => {
                  edit(n.body)
                  select(n)
                  target(n.scope)
                }}
              >
                Edit
              </button>
              <button onClick={() => send({ action: 'delete', id: n.id, revision: n.revision })}>
                Delete
              </button>
            </div>
          ))}
        </>
      )}
    </section>
  )
}
