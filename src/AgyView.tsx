import { lazy, Suspense, useEffect, useRef, useState, useReducer } from 'react'
import { ArrowUp, Square, ImagePlus, Terminal, Plus, Orbit, X, Layers, Gauge, Workflow } from 'lucide-react'
import { Prose } from './messages'
import { stage, discard, type Photo } from './attachments'
import type { Prefs } from './api'
import type { AgyConfiguration, AgyEvent, AgyRow, agyInfo } from './agy'
import { RuntimeSelector } from './RuntimeSelector'
import './agy.css'
const Console = lazy(async () => ({ default: (await import('./TerminalView')).TerminalView }))
const api = window.base
type Info = Awaited<ReturnType<typeof agyInfo>>
type Thread = {
  id: string
  cwd: string
  native?: string
  model?: string
  effort?: string
  configuration?: AgyConfiguration
  draft: string
  photos: Photo[]
  messages: AgyEvent[]
  execution?: string
  state: string
  approval?: AgyEvent
  loaded?: boolean
  terminal?: boolean
  error?: string
  reading?: boolean
}
const reason = (e: unknown) => String(e).split('Error: ').at(-1)!.slice(0, 240)
export function AgySettings() {
  const [message, set] = useState('Checking…')
  async function check(action: 'choose' | 'reset' | 'check' | 'models') {
    try {
      const info = await api.agyInfo(action)
      set(
        'AGY ' +
          info.version +
          ' · ' +
          info.path +
          (action === 'models' ? ' · ' + info.models.length + ' models available' : ''),
      )
      window.dispatchEvent(new Event('agy-config'))
    } catch (e) {
      set(reason(e))
    }
  }
  useEffect(() => {
    void check('check')
  }, [])
  return (
    <>
      <p>{message}</p>
      <button className="row" onClick={() => check('choose')}>
        Choose trusted agy.exe…
      </button>
      <button className="row" onClick={() => check('reset')}>
        Use automatic detection
      </button>
      <button className="row" onClick={() => check('models')}>
        Check model availability
      </button>
      <p>
        Sign in via agy login in your own terminal. Model selection is per session. AGY uses its own
        permissions. Claude panel tools are unavailable.
      </p>
    </>
  )
}
export function useAgy(p: Prefs | undefined, before: () => void) {
  const threads = useRef(new Map<string, Thread>()).current
  const lastOpened = useRef(new Map<string, string>()).current
  const [selected, choose] = useState('')
  const [, paint] = useReducer((n) => n + 1, 0)
  const [info, setInfo] = useState<Info>()
  const [notice, warn] = useState('')
  const [consoleId, show] = useState('')
  const [options, setOptions] = useState<'model' | 'effort'>()
  const [search, setSearch] = useState('')
  const [agents, showAgents] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const input = useRef<HTMLInputElement>(null)
  const cwd = p?.cwd || ''
  const current = threads.get(selected)
  const t = current?.cwd === cwd ? current : undefined
  const hide = () => {
    setOptions(undefined)
    choose('')
  }
  async function discover(models = false) {
    try {
      setInfo(await api.agyInfo(models ? 'models' : 'check'))
      warn('')
    } catch (e) {
      warn(reason(e))
    }
  }
  useEffect(() => {
    const reload = () => {
      setInfo(undefined)
      void discover()
    }
    window.addEventListener('agy-config', reload)
    let frame = 0
    const off = api.onAgy((e) => {
      const x = threads.get(e.id)
      if (!x || e.runtime !== 'agy' || x.execution !== e.execution) return
      const last = x.messages.at(-1)
      if (e.type === 'model') x.model = e.text
      else if (e.type === 'configuration') x.configuration = e.configuration
      else if (e.type === 'ready') x.state = 'Running'
      else if (e.type === 'permission') x.approval = e
      else if (e.type === 'tool') {
        const tool = x.messages.find(
          (m) => m.type === 'tool' && m.execution === e.execution && m.key === e.key,
        )
        if (tool) tool.text = e.text
        else x.messages.push(e)
      } else if (e.type === 'assistant' && last?.type === e.type && last.execution === e.execution)
        last.text += e.text
      else x.messages.push(e)
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0
          paint()
        })
    })
    return () => {
      cancelAnimationFrame(frame)
      off()
      window.removeEventListener('agy-config', reload)
    }
  }, [])
  useEffect(() => {
    if (!p) return
    for (const x of threads.values())
      if (!p.roots.includes(x.cwd) && !x.execution && !x.terminal) threads.delete(x.id)
    for (const row of p.agy || [])
      if (!row.link && !threads.has(row.id) && p.roots.includes(row.cwd))
        threads.set(row.id, { ...row, draft: '', photos: [], messages: [] })
    paint()
  }, [p])
  useEffect(() => {
    if (area.current && follow.current) area.current.scrollTop = area.current.scrollHeight
  })
  async function run(x: Thread, load = false, configure = false) {
    if (x.execution || x.terminal || x.reading) return
    const prompt = load ? undefined : x.draft.trim()
    if (!load && !prompt) return
    if (load) x.messages = []
    const execution = crypto.randomUUID()
    x.execution = execution
    x.state = load ? 'Loading' : 'Starting'
    x.error = ''
    follow.current = true
    if (prompt) {
      x.messages.push({ runtime: 'agy', type: 'user', text: prompt, id: x.id, execution })
      x.draft = ''
    }
    paint()
    try {
      const result = await api.agyRun({
        cwd: x.cwd,
        id: x.id,
        execution,
        prompt,
        model: x.model,
        effort: configure || prompt ? x.effort : undefined,
        configure: configure ? true : undefined,
        imageIds: prompt ? x.photos.map((photo) => photo.id) : undefined,
      })
      x.native = result.native
      x.loaded = !!x.native && (!load || result.state !== 'stopped' || x.messages.length > 0)
      x.state = result.state
      if (prompt) {
        for (const photo of x.photos) discard(x.id, photo)
        x.photos = []
      }
    } catch (e) {
      x.state = 'Failed'
      x.error = reason(e)
      const row = (await api.prefs()).agy?.find((r) => r.id === x.id)
      if (row?.native) x.native = row.native
      if (prompt && !x.messages.some((m) => m.execution === execution && m.type !== 'user')) {
        x.draft = prompt
        x.messages = x.messages.filter((m) => m.execution !== execution)
      }
    } finally {
      x.execution = undefined
      x.approval = undefined
      paint()
    }
  }
  function open(x: Thread) {
    before()
    setOptions(undefined)
    showAgents(false)
    lastOpened.set(x.cwd, x.id)
    choose(x.id)
    follow.current = true
    if (!info) void discover()
    if (x.native && !x.loaded && !x.terminal && !x.execution) void run(x, true)
  }
  function start(project = cwd) {
    const id = crypto.randomUUID()
    const x = { id, cwd: project, draft: '', messages: [], photos: [], state: 'New' }
    threads.set(id, x)
    open(x)
  }
  async function attach(x: Thread, files: FileList) {
    if (x.execution || x.reading || x.terminal) return
    x.reading = true
    paint()
    try {
      for (const file of Array.from(files)) {
        if (x.photos.length >= 5) throw Error('Up to five images.')
        x.photos.push(await stage(x.id, file))
      }
    } catch (e) {
      x.error = reason(e)
    } finally {
      x.reading = false
      paint()
    }
  }
  async function respond(x: Thread, yes: boolean) {
    if (!x.approval?.key || !x.execution) return
    try {
      await api.agyApprove(x.id, x.execution, x.approval.key, yes)
      x.approval = undefined
    } catch (e) {
      x.error = reason(e)
    }
    paint()
  }
  const all = [...threads.values()]
  const rows = all.filter((x) => x.cwd === cwd)
  const locked = !!(t?.execution || t?.terminal || t?.reading)
  const saved = t?.native
  const modelOptions =
    t?.configuration?.model?.options ?? info?.models.map(({ id, name }) => ({ value: id, name })) ?? []
  const modelLabel = modelOptions.find((m) => m.value === t?.model)?.name || t?.model || 'Native default'
  const effortOptions = t?.configuration?.effort
  function selectOptions(kind: 'model' | 'effort') {
    setSearch('')
    setOptions((previous) => (previous === kind ? undefined : kind))
    if (kind === 'model' && !modelOptions.length) void discover(true)
    if (kind === 'effort' && t && !t.configuration && !locked) void run(t, true, true)
  }
  return {
    active: !!t,
    hide,
    resume(project: string) {
      const previous = threads.get(lastOpened.get(project) || '')
      const saved = previous || [...threads.values()].find((thread) => thread.cwd === project)
      if (saved) open(saved)
      else start(project)
    },
    sidebar: cwd && (
      <div className="agyList">
        <button
          title="New AGY session"
          className="row"
          onClick={() => window.dispatchEvent(new Event('new-agy'))}
        >
          <Orbit />
          New AGY session
          <Plus />
        </button>
        {rows.map((x) => (
          <button key={x.id} className={'row ' + (t === x ? 'selected' : '')} onClick={() => open(x)}>
            <Orbit />
            <span className="truncate">AGY · {(x.native || x.id).slice(0, 8)}</span>
            <small>{x.terminal ? 'CLI' : x.state}</small>
          </button>
        ))}
      </div>
    ),
    body: (
      <main
        className="agyMain"
        style={{ display: t ? 'flex' : 'none' }}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (t) void attach(t, e.dataTransfer.files)
        }}
        onPaste={(e) => {
          e.stopPropagation()
          if (t && e.clipboardData.files.length) {
            e.preventDefault()
            void attach(t, e.clipboardData.files)
          }
        }}
      >
        {t && (
          <header className="bar">
            <Orbit />
            <b>AGY {info?.version}</b>
            <span className="truncate">
              {cwd.split('\\').at(-1)} · {t.state}
            </span>
            <div className="spacer" />
            <button title="Sub-agents" aria-expanded={agents} onClick={() => showAgents((open) => !open)}>
              <Workflow /> Sub-agents
            </button>
            <button
              disabled={!saved || !!t.execution}
              onClick={() => {
                t.terminal = true
                show(t.id)
                paint()
              }}
            >
              <Terminal />
              Native CLI
            </button>
            <button title="Close AGY view" onClick={hide}>
              <X />
            </button>
          </header>
        )}
        {t && agents && (
          <aside className="agyIssue">
            Antigravity ACP does not expose an individual sub-agent lifecycle or controls here.
          </aside>
        )}
        {all
          .filter((x) => x.terminal)
          .map((x) => (
            <Suspense key={x.id} fallback={null}>
              <Console
                cwd={x.cwd}
                native={{ runtime: 'agy', id: x.id }}
                onChat={() => show('')}
                onClose={() => {}}
                visible={t === x && consoleId === x.id}
                onExit={(code, msg) => {
                  x.terminal = false
                  show((current) => (current === x.id ? '' : current))
                  if (code) {
                    x.error = msg || 'AGY exited · ' + code
                    paint()
                  } else void run(x, true)
                }}
              />
            </Suspense>
          ))}
        {t && (!t.terminal || consoleId !== t.id) && (
          <>
            <div
              className="agyHistory"
              ref={area}
              onScroll={(e) => {
                const el = e.currentTarget
                follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 64
              }}
            >
              {!t.messages.length && (
                <div className="agyEmpty">
                  <Orbit />
                  <h2>AGY</h2>
                  <p>{t.execution ? t.state : 'Native Antigravity session'}</p>
                  <small>Default permissions · Claude panel control unavailable</small>
                </div>
              )}
              {t.messages.map((m, i) => (
                <div key={i} className={'agyLine ' + m.type}>
                  {m.type === 'assistant' && (!t.execution || i < t.messages.length - 1) ? (
                    <Prose value={m.text} cwd={t.cwd} />
                  ) : (
                    m.text
                  )}
                </div>
              ))}
            </div>
            {(notice || t.error) && (
              <div className="agyIssue" role="alert">
                {t.error || notice}
              </div>
            )}
            {t.approval && (
              <div className="agyPermit">
                <pre>{t.approval.text}</pre>
                <button onClick={() => respond(t, false)}>Deny</button>
                <button onClick={() => respond(t, true)}>Allow once</button>
              </div>
            )}
            {t.terminal ? (
              <div className="runtimeNotice">
                AGY Native CLI owns input · Exit the CLI before sending messages.
              </div>
            ) : (
              <div
                className="agyDock"
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && options) {
                    e.stopPropagation()
                    setOptions(undefined)
                  }
                }}
              >
                {t.photos.map((photo) => (
                  <button
                    key={photo.id}
                    disabled={locked}
                    onClick={() => {
                      discard(t.id, photo)
                      t.photos = t.photos.filter((f) => f !== photo)
                      paint()
                    }}
                  >
                    <img width="52" src={photo.thumb} />
                    <X />
                  </button>
                ))}
                <textarea
                  key={t.id}
                  autoFocus
                  aria-label="AGY prompt"
                  placeholder="Message AGY…"
                  disabled={locked}
                  value={t.draft}
                  onChange={(e) => {
                    t.draft = e.target.value
                    paint()
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      void run(t)
                    }
                  }}
                />
                <footer>
                  <input
                    type="file"
                    hidden
                    ref={input}
                    multiple
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={(e) => {
                      if (e.target.files) void attach(t, e.target.files)
                      e.target.value = ''
                    }}
                  />
                  <button title="Attach AGY images" disabled={locked} onClick={() => input.current?.click()}>
                    <ImagePlus />
                  </button>
                  <div className="spacer" />
                  <RuntimeSelector
                    runtime="agy"
                    disabled={locked || !t.native}
                    select={(runtime) => {
                      if (runtime !== 'claude' || !t.native || locked) return
                      if (t.photos.length) {
                        t.error = 'Remove staged images before linking this legacy session.'
                        paint()
                        return
                      }
                      const adopt = crypto.randomUUID()
                      const execution = crypto.randomUUID()
                      t.execution = execution
                      paint()
                      void api
                        .agyRun({ id: t.id, execution, cwd: t.cwd, adopt })
                        .then(() => {
                          threads.delete(t.id)
                          hide()
                          window.dispatchEvent(
                            new CustomEvent('legacy-linked', {
                              detail: { id: adopt, cwd: t.cwd, draft: t.draft },
                            }),
                          )
                        })
                        .catch((e) => {
                          t.error = reason(e)
                        })
                        .finally(() => {
                          t.execution = undefined
                          paint()
                        })
                    }}
                  />
                  <button
                    title={t.model || 'AGY model'}
                    aria-label={'AGY model · ' + modelLabel}
                    aria-expanded={options === 'model'}
                    disabled={locked}
                    onClick={() => selectOptions('model')}
                  >
                    <Layers />
                    <span className="truncate">{modelLabel}</span>
                  </button>
                  <button
                    title="AGY effort"
                    aria-expanded={options === 'effort'}
                    onClick={() => selectOptions('effort')}
                  >
                    <Gauge />
                    {t.effort || effortOptions?.currentValue || 'Effort'}
                  </button>
                  {t.execution ? (
                    <button
                      title="Stop AGY"
                      onClick={() => {
                        if (t.execution) {
                          t.state = 'Stopping'
                          paint()
                          void api.agyStop(t.id, t.execution).catch((e) => {
                            t.error = reason(e)
                            paint()
                          })
                        }
                      }}
                    >
                      <Square />
                    </button>
                  ) : (
                    <button
                      className="send"
                      title="Send to AGY"
                      disabled={locked || !t.draft.trim()}
                      onClick={() => run(t)}
                    >
                      <ArrowUp />
                    </button>
                  )}
                </footer>
                {options && (
                  <section
                    className="agyOptions"
                    aria-label={options === 'model' ? 'Choose AGY model' : 'Choose AGY effort'}
                  >
                    {options === 'model' ? (
                      <>
                        <header>
                          <input
                            aria-label="Search AGY models"
                            placeholder="Search name or ID"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                          />
                          <button disabled={locked} onClick={() => void run(t, true, true)}>
                            Refresh
                          </button>
                        </header>
                        {modelOptions
                          .filter((model) =>
                            (model.name + ' ' + model.value).toLowerCase().includes(search.toLowerCase()),
                          )
                          .map((model) => (
                            <button
                              className="row"
                              disabled={locked}
                              key={model.value}
                              aria-pressed={t.model === model.value}
                              onClick={() => {
                                if (t.model !== model.value) {
                                  t.model = model.value
                                  t.effort = undefined
                                  t.configuration = undefined
                                  void run(t, true, true)
                                }
                                setOptions(undefined)
                              }}
                            >
                              <span>
                                {model.name}
                                <small>{model.value}</small>
                              </span>
                            </button>
                          ))}
                      </>
                    ) : (
                      <>
                        {effortOptions ? (
                          <>
                            <small>Native setting · {effortOptions.currentValue}</small>
                            {effortOptions.options.map((choice) => (
                              <button
                                className="row"
                                key={choice.value}
                                disabled={locked}
                                aria-pressed={(t.effort || effortOptions.currentValue) === choice.value}
                                onClick={() => {
                                  t.effort = choice.value
                                  void run(t, true, true)
                                }}
                              >
                                {choice.name}
                              </button>
                            ))}
                          </>
                        ) : (
                          <p>
                            {locked
                              ? 'Checking Antigravity…'
                              : 'AGY has reported no effort options for this model.'}
                          </p>
                        )}
                        <button disabled={locked} onClick={() => void run(t, true, true)}>
                          Check runtime
                        </button>
                      </>
                    )}
                  </section>
                )}
              </div>
            )}
          </>
        )}
      </main>
    ),
  }
}
