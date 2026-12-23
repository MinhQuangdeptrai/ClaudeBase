import { useEffect, useState } from 'react'
import type { ContextDraft, ContextOptions } from './continuity'
import type { Chat } from './state'
import { promptText } from './prompt-text'
import './memory.css'

const api = window.base
const presets = { Minimal: 3000, Balanced: 8000, Extended: 16000 }
const estimate = (value: string) => '~' + Math.ceil(value.length / 4).toLocaleString() + ' tokens'
export function ContextInspector({ chat, changed }: { chat: Chat; changed: () => void }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof api.contextPreview>>>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const options = chat.contextOptions ?? {}
  const prompt =
    promptText(chat) || (chat.runtime === 'agy' && chat.photos.length ? 'See attached images.' : '')
  const imageNames = chat.photos.map((photo) => photo.name)
  const [tick, refresh] = useState(0)
  const payload = JSON.stringify({ runtime: chat.runtime || 'claude', prompt, images: imageNames, options })
  useEffect(() => {
    let current = true
    setLoading(true)
    const timer = setTimeout(async () => {
      try {
        const snapshot = await api.contextPreview(chat.cwd, chat.id, JSON.parse(payload) as ContextDraft)
        if (current) {
          setResult(snapshot)
          setError('')
        }
      } catch (error) {
        if (current) {
          setResult(undefined)
          setError(String(error))
        }
      } finally {
        if (current) setLoading(false)
      }
    }, 200)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [payload, chat.cwd, chat.id, chat.status, tick])
  function update(change: ContextOptions) {
    chat.contextOptions = { ...options, ...change }
    changed()
  }
  const selected = options.budget ?? result?.budget ?? 8000
  const preset = Object.entries(presets).find(([, size]) => size === selected)?.[0] ?? 'Custom'
  const report = result
    ? (result.context ? result.context + '\n\nCurrent user request:\n' : '') + result.prompt
    : ''
  return (
    <section className="memoryPane" aria-label="Context Inspector">
      <header>
        <strong>Context Inspector · {chat.runtime === 'agy' ? 'Antigravity' : 'Claude Code'}</strong>
        <button onClick={() => refresh(tick + 1)}>Refresh</button>
      </header>
      <small>
        Preview of ClaudeBase-managed text for the next send. Native prompts, retained history, hidden
        reasoning and image token counts are unavailable here. The preview can change as the project or memory
        changes.
      </small>
      <label>
        Context budget{' '}
        <select
          value={preset}
          onChange={(e) =>
            update({
              budget:
                presets[e.target.value as keyof typeof presets] ??
                (preset === 'Custom' ? selected : Math.min(48000, selected + 1)),
            })
          }
        >
          {Object.keys(presets).map((name) => (
            <option key={name}>{name}</option>
          ))}
          <option>Custom</option>
        </select>
      </label>
      {preset === 'Custom' && (
        <label>
          Characters{' '}
          <input
            key={selected}
            type="number"
            min="1000"
            max="48000"
            defaultValue={selected}
            onBlur={(e) => {
              const n = Number(e.target.value)
              if (Number.isInteger(n) && n >= 1000 && n <= 48000) update({ budget: n })
              else e.target.value = String(selected)
            }}
          />
        </label>
      )}
      <label>
        <input
          type="checkbox"
          checked={!!options.skipMemory}
          onChange={(e) => update({ skipMemory: e.target.checked })}
        />{' '}
        Skip shared memory on next send
      </label>
      {options.skipMemory && (
        <small>
          The handoff checkpoint and recent conversation still transfer. The next runtime may need
          clarification if a skipped note contains a current constraint.
        </small>
      )}
      {loading && <p role="status">Preparing preview…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && result && (
        <>
          <header>
            <strong>Managed text · {estimate(report || '')}</strong>
            <button
              onClick={() =>
                api.copyText([report, ...result.images.map((name) => 'Image reference: ' + name)].join('\n'))
              }
            >
              Copy redacted report
            </button>
          </header>
          <details open>
            <summary>Current user request · {estimate(result.prompt)}</summary>
            <pre>{result.prompt || 'Empty draft'}</pre>
          </details>
          {result.images.length > 0 && (
            <details>
              <summary>{result.images.length} image references</summary>
              <pre>{result.images.join('\n')}</pre>
            </details>
          )}
          {result.parts
            .filter((p) => p.kind !== 'memory')
            .map((part, i) => (
              <details key={i}>
                <summary>
                  {part.kind === 'history' ? 'Recent conversation' : part.kind} · {estimate(part.text)}
                </summary>
                <pre>{part.text}</pre>
              </details>
            ))}
          {result.candidates.map((note) => {
            const included = result.parts.find((p) => p.note?.id === note.id)
            const omitted = (options.omit || []).includes(note.id)
            return (
              <details key={note.id}>
                <summary>
                  {note.scope} memory ·{' '}
                  {included
                    ? estimate(included.text)
                    : omitted
                      ? 'Excluded for next send'
                      : 'Outside budget or already sent'}
                </summary>
                <small>
                  {note.origin} · revision {note.revision} · source conversation {note.source}
                </small>
                <pre>{included?.text || note.body}</pre>
                <label>
                  <input
                    type="checkbox"
                    checked={omitted}
                    onChange={(e) =>
                      update({
                        omit: e.target.checked
                          ? [...(options.omit || []), note.id]
                          : (options.omit || []).filter((id) => id !== note.id),
                      })
                    }
                  />{' '}
                  Exclude for next send
                </label>
              </details>
            )
          })}
        </>
      )}
    </section>
  )
}
