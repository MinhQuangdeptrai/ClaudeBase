import { RuntimeMark } from './RuntimeSelector'
import { measurements } from './performance'
import math from 'remark-math'
import { useLayoutEffect, memo, useState, useRef, useEffect, isValidElement, type ReactNode } from 'react'
import type { AgentInfo } from './shared'
import { Pet } from './Clawd'
import { Fragment, Children } from 'react'
import { TerminalText } from './TerminalText'
import { linked, FileLink, LocalImage, localUrl } from './Links'
import { Stats } from './Review'
import { thumbnail } from './attachments'
import type { Picture } from './shared'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import hljs from 'highlight.js/lib/common'
import {
  Check,
  ChevronRight,
  FilePenLine,
  FileText,
  Search,
  Terminal,
  Workflow,
  ShieldQuestion,
  AlertCircle,
  Wrench,
  ExternalLink,
} from 'lucide-react'
import type { Entry, Approval } from './shared'
import { basename } from './state'
import Formula from './Formula'
import { CopyText, Syntax, InlineDiff, extension } from './InlineDiff'
export { CopyText }
function Code({ children, source }: { children?: ReactNode; source?: string }) {
  const props: any = isValidElement<any>(children) ? children.props : {}
  const lang = (props.className || '').replace('language-', '')
  const code = String(props.children ?? '').replace(/\n$/, '')
  if (source && props.className?.includes('math-display')) return <Formula tex={code} source={source} block />
  return (
    <section className="code">
      <header>
        {lang || 'text'}
        <CopyText value={code} />
      </header>
      <pre>
        <Syntax lang={lang} code={code} />
      </pre>
    </section>
  )
}
const decorate = (children: ReactNode) =>
  Children.map(children, (x) => (typeof x === 'string' ? linked(x) : x))
export const Prose = memo(function Prose({ value, cwd }: { value: string; cwd: string }) {
  const start = performance.now()
  useLayoutEffect(() => {
    measurements.format = +(performance.now() - start).toFixed(2)
  }, [value])
  return (
    <div className="prose">
      <Markdown
        urlTransform={(url) => (/^(?:https?:|[a-z]:[\\/])|^(?![a-z][a-z\d+.-]*:|\/\/)/i.test(url) ? url : '')}
        remarkPlugins={value.includes('$') ? [gfm, math] : [gfm]}
        skipHtml
        components={{
          pre: ({ node, children }) => (
            <Code source={value.slice(node?.position?.start.offset, node?.position?.end.offset)}>
              {children}
            </Code>
          ),
          p: ({ children }) => <p>{decorate(children)}</p>,
          li: ({ children }) => <li>{decorate(children)}</li>,
          td: ({ children }) => <td>{decorate(children)}</td>,
          code: ({ children, className, node }) => {
            if (className?.includes('math-inline')) {
              const source = value.slice(node?.position?.start.offset, node?.position?.end.offset)
              return <Formula tex={String(children)} source={source} />
            }
            return <code>{decorate(children)}</code>
          },
          blockquote: ({ children, node }) => {
            const prefix = (node?.children.find((x: any) => x.tagName === 'p') as any)?.children?.[0]?.value
            return (
              <blockquote
                className={/^\[!(WARNING|CAUTION|IMPORTANT)\]/i.test(prefix || '') ? 'warning' : ''}
              >
                {children}
              </blockquote>
            )
          },
          img: ({ alt, src }) =>
            typeof src === 'string' && src ? (
              <LocalImage cwd={cwd} path={localUrl(src)} alt={alt} />
            ) : (
              <span>{alt}</span>
            ),
          table: ({ children }) => (
            <div className="scroll">
              <table>{children}</table>
            </div>
          ),
          a: ({ href, children }) =>
            href ? (
              <FileLink path={/^https?:/i.test(href) ? href : localUrl(href)}>{children}</FileLink>
            ) : (
              <span>{children}</span>
            ),
        }}
      >
        {value}
      </Markdown>
    </div>
  )
})
function summary(e: Entry) {
  let data: any = {}
  try {
    data = JSON.parse(e.text) || {}
  } catch {}
  const file = typeof data.file_path === 'string' ? data.file_path : ''
  const tools: Record<string, [typeof Check, string, unknown]> = {
    ToolSearch: [Search, 'Discover tools', data.query],
    Read: [FileText, 'Read', file],
    Write: [FilePenLine, 'Write', file],
    Edit: [FilePenLine, 'Edit', file],
    MultiEdit: [FilePenLine, 'Edit', file],
    Glob: [Search, 'Find files', data.pattern],
    Grep: [Search, 'Search', data.pattern],
    WebSearch: [Search, 'Web search', data.query],
    Bash: [
      Terminal,
      /\b(test|pytest|vitest|jest)\b/.test(String(data.command)) ? 'Run tests' : 'Run command',
      data.command,
    ],
    PowerShell: [Terminal, 'PowerShell', data.command],
    Agent: [Workflow, 'Subagent', data.description],
    Task: [Workflow, 'Task', data.description],
  }
  const [Icon, label, info] = Object.hasOwn(tools, e.tool || '')
    ? tools[e.tool!]
    : ([
        Wrench,
        e.tool?.startsWith('mcp__')
          ? 'MCP · ' + e.tool.split('__').at(-1)!.replaceAll('_', ' ').slice(0, 26)
          : e.tool?.slice(0, 32) || 'Tool result',
        '',
      ] as const)
  return { Icon, label, file, info: typeof info === 'string' ? info : '' }
}
interface Location {
  cwd: string
  session: string
  zoom: (url: string, name: string) => void
}
function PhotoView({ picture: p, cwd, session, zoom }: Location & { picture: Picture }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [small, set] = useState(p.thumb)
  const [failed, fail] = useState(false)
  const name = p.name || 'Attached image'
  const read = async () => p.url || window.base.picture(cwd, session, p.message!, p.index!)
  useEffect(() => {
    if (p.thumb) return
    let alive = true
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        read()
          .then(thumbnail)
          .then((v) => {
            p.thumb = v
            if (alive) set(v)
          })
          .catch(() => {
            if (alive) fail(true)
          })
      },
      { rootMargin: '240px' },
    )
    observer.observe(ref.current!)
    return () => {
      alive = false
      observer.disconnect()
    }
  }, [p, session, cwd])
  return (
    <button
      className="sentPhoto"
      ref={ref}
      title={name}
      disabled={failed}
      onClick={() =>
        void read()
          .then((url) => zoom(url, name))
          .catch(() => fail(true))
      }
    >
      {small ? (
        <img src={small} alt={name} loading="lazy" />
      ) : failed ? (
        'Image unavailable'
      ) : (
        'Loading image…'
      )}
    </button>
  )
}
const expandedTools = new WeakSet<Entry>()
function Activity({
  e,
  result,
  running,
  superMode,
}: {
  e: Entry
  result?: Entry
  running?: boolean
  superMode?: boolean
}) {
  const [expanded, set] = useState(() => expandedTools.has(e))
  const { Icon, label, info, file } = summary(e)
  const outcome = result || (e.kind === 'result' ? e : undefined)
  const elapsed =
    e.at && outcome?.at && outcome.at >= e.at ? ((outcome.at - e.at) / 1000).toFixed(1) + ' s' : ''
  const modified = outcome && !outcome.failed && /^(Edit|Write|MultiEdit)$/.test(e.tool || '')
  const change = modified && outcome.delta
  return (
    <details
      className={'tool timeline ' + (e.parent ? 'child' : '')}
      open={expanded}
      onToggle={(ev) => {
        const on = ev.currentTarget.open
        if (on) expandedTools.add(e)
        else expandedTools.delete(e)
        set(on)
      }}
    >
      <summary data-file={file || undefined}>
        <ChevronRight />
        <Icon />
        <b>{label}</b>
        <span className="truncate">{file ? basename(file) : info.slice(0, 150)}</span>
        {change && (
          <span title="Changes in this operation">
            <Stats items={[{ ...change, path: file, status: e.tool || '' }]} />
          </span>
        )}
        {outcome ? (
          outcome.failed ? (
            <AlertCircle className="red" />
          ) : (
            <Check className="green" />
          )
        ) : running ? (
          <i className={'dot active ' + (superMode ? 'ultra' : '')} />
        ) : null}
      </summary>
      {expanded && (
        <div className="details">
          <header>
            {[e.tool, e.toolId].filter(Boolean).join(' · ')} {elapsed && ' · ' + elapsed}
            <CopyText value={e.text} />
          </header>
          {file && <FileLink path={file} />}
          {change && outcome?.patch && <InlineDiff file={file} patch={outcome.patch} />}
          {modified && !outcome?.patch && <p>Diff preview unavailable for this result.</p>}
          {e.kind === 'tool' &&
            (modified ? (
              <details className="diffArgs">
                <summary>JSON arguments</summary>
                <pre>
                  <Syntax lang="json" code={e.text} />
                </pre>
              </details>
            ) : (
              <pre>
                <Syntax lang="json" code={e.text} />
              </pre>
            ))}
          {outcome && (
            <>
              <header>
                {outcome.failed ? 'Failed' : 'Result'}
                <CopyText value={outcome.text} />
              </header>
              {e.tool === 'Read' && !outcome.failed && hljs.getLanguage(extension(file)) ? (
                <pre>
                  <Syntax lang={extension(file)} code={outcome.text} />
                </pre>
              ) : /[\x1b┌╭│]/.test(outcome.text) ? (
                <TerminalText text={outcome.text} />
              ) : (
                <pre>{linked(outcome.text) || 'No text returned'}</pre>
              )}
            </>
          )}
        </div>
      )}
    </details>
  )
}
const Row = memo(function Row({
  e,
  result,
  cwd,
  session,
  zoom,
  running,
  superMode,
  footer,
}: Location & {
  footer?: string
  e: Entry
  result?: Entry
  running?: boolean
  superMode?: boolean
}) {
  if (e.kind === 'user')
    return (
      <div className="user">
        <div className="bubble">
          {!!e.pictures?.length && (
            <div className="sentPhotos">
              {e.pictures.map((p, i) =>
                p.message || p.url ? (
                  <PhotoView key={i} picture={p} session={session} cwd={cwd} zoom={zoom} />
                ) : (
                  <small key={i}>{p.name || 'Image'} · native attachment</small>
                ),
              )}
            </div>
          )}
          {e.text}
          {e.failed && <small>Attachment delivery unconfirmed</small>}
        </div>
        <CopyText value={e.text} />
      </div>
    )
  if (e.kind === 'assistant')
    return (
      <article data-message={e.messageId || rowKey(e)}>
        {e.runtime && (
          <small className="runtimeCredit" data-credit={e.runtime} title={e.model}>
            <RuntimeMark runtime={e.runtime} />
            {e.runtime === 'agy' ? 'Antigravity' : 'Claude Code'}
          </small>
        )}
        {/[\x1b]|^[ \t]*[┌╭│]/m.test(e.text) ? (
          <TerminalText text={e.text} />
        ) : (
          <Prose value={e.text} cwd={cwd} />
        )}
        <div className="replyActions">
          {footer && <span className="usage">{footer}</span>}
          <CopyText value={e.text} label="Copy response" />
        </div>
      </article>
    )
  if (e.kind === 'error' || e.kind === 'notice')
    return (
      <div className={'note ' + e.kind}>
        {e.kind === 'error' && <AlertCircle />}
        <span>{e.text}</span>
      </div>
    )
  return <Activity {...{ e, result, running, superMode }} />
})
function roleColor(role: string) {
  if (/explor/i.test(role)) return '#6aa6f8'
  if (/review/i.test(role)) return '#5cc493'
  if (/plan/i.test(role)) return '#e5b84e'
  if (/implement/i.test(role)) return '#d97757'
  return ['#6fb8c7', '#f48998', '#98b7ed', '#85c787'][
    Array.from(role).reduce((h, c) => h + c.charCodeAt(0), 0) % 4
  ]
}
function Team({ agents, rows, running }: { agents: AgentInfo[]; rows: Entry[]; running: boolean }) {
  return (
    <details open className="team">
      <summary>
        <Workflow />
        Agent Team <small>{agents.length}</small>
      </summary>
      {agents.map((a) => {
        const live = a.status === 'running' && running
        const activity = rows.filter((e) => e.parent === a.toolId && e.parent)
        const outcome = rows.find((e) => e.kind === 'result' && e.toolId === a.toolId)
        const stats = [
          a.duration != null && (a.duration / 1000).toFixed(1) + ' s',
          a.model,
          a.calls != null && a.calls + ' tool calls',
          a.tokens != null && a.tokens.toLocaleString() + ' tokens',
        ].filter(Boolean)
        return (
          <details key={a.id} className="agent" data-status={a.status}>
            <summary>
              <Pet color={roleColor(a.role || a.name || a.id)} phase={live ? 'working' : 'static'} />
              <b>{a.name || a.role || a.id}</b>
              <span className="truncate">{a.description}</span>
              <small>{a.status}</small>
            </summary>
            <div>
              <small>{[a.name && a.role, a.id, ...stats].filter(Boolean).join(' · ')}</small>
              <p>{a.prompt || a.description}</p>
              {a.last && <small>{a.last}</small>}
              {activity.map((e) => (
                <details key={rowKey(e)}>
                  <summary>{e.tool || e.kind}</summary>
                  <pre>{e.text}</pre>
                </details>
              ))}
              {a.result && <p>{a.result}</p>}
              {outcome && (
                <details>
                  <summary>{outcome.failed ? 'Error' : 'Result'}</summary>
                  <pre>{outcome.text}</pre>
                </details>
              )}
            </div>
          </details>
        )
      })}
    </details>
  )
}
const keys = new WeakMap<Entry, number>()
let sequence = 0
function rowKey(e: Entry) {
  if (!keys.has(e)) keys.set(e, ++sequence)
  return keys.get(e)
}
const opened = new WeakSet<Entry>()
function elapsed(ms: number) {
  if (ms < 60000) return (ms / 1000).toFixed(1) + ' s'
  const secs = Math.floor(ms / 1000)
  return Math.floor(secs / 60) + 'm ' + (secs % 60) + 's'
}
function TurnRows({
  rows,
  results,
  tools,
  agents,
  running,
  superMode,
  ...location
}: Location & {
  rows: Entry[]
  results: Map<string | undefined, Entry>
  tools: Set<string | undefined>
  agents?: AgentInfo[]
  running: boolean
  superMode?: boolean
}) {
  const first = rows[0]
  const end = first.end
  const [expanded, expand] = useState(() => opened.has(first))
  const reply = (e: Entry) => e.kind === 'assistant' && !e.parent
  const trace = (e: Entry) =>
    e !== first && !reply(e) && e.kind !== 'error' && (e.kind !== 'notice' || e.progress === true)
  const activity = !!agents?.length || rows.some(trace)
  const toolCount = rows.filter((e) => e.kind === 'tool').length
  const latestTool = rows.findLast((e) => e.kind === 'tool')
  const collapsible = (!!end || first.archived || (running && rows.some(trace))) && activity
  const folded = collapsible && !expanded
  const errors = rows.filter((e) => e.kind === 'result' && e.failed).length
  const lastReply = rows.findLast(reply)
  const duration = end?.duration == null ? '' : elapsed(end.duration)
  const status = end?.status === 'done' ? 'Complete' : end?.status === 'failed' ? 'Failed' : 'Stopped'
  const footer = end ? [status, !activity && duration].filter(Boolean).join(' · ') : undefined
  const stepLabel = toolCount ? `${toolCount} ${toolCount === 1 ? 'step' : 'steps'}` : ''
  const title = !end
    ? running
      ? ['Working', stepLabel || '1 step'].join(' · ')
      : 'Activity'
    : end.status === 'done'
      ? [duration ? 'Worked for ' + duration : 'Activity', stepLabel].filter(Boolean).join(' · ')
      : [status, duration, stepLabel].filter(Boolean).join(' · ')
  return (
    <>
      {rows.map((e, i) => (
        <Fragment key={rowKey(e)}>
          {!(folded && trace(e)) && !(e.kind === 'result' && e.toolId && tools.has(e.toolId)) && (
            <Row
              {...location}
              e={e}
              running={running && (e.kind !== 'assistant' || i === rows.length - 1)}
              superMode={superMode}
              result={e.kind === 'tool' ? results.get(e.toolId) : undefined}
              footer={lastReply === e ? footer : undefined}
            />
          )}
          {i === 0 && collapsible && (
            <button
              className={'trace' + (!end && running ? ' live' : '')}
              aria-expanded={expanded}
              onClick={() => {
                if (expanded) opened.delete(first)
                else opened.add(first)
                expand(!expanded)
              }}
            >
              {!end && running && <i className="dot active" aria-hidden />}
              {title}
              {!end && running && folded && latestTool?.tool && (
                <span className="latest">· {latestTool.tool}</span>
              )}{' '}
              {!!errors && (
                <span className="red">
                  {errors} tool {errors === 1 ? 'error' : 'errors'}
                </span>
              )}
              <ChevronRight />
            </button>
          )}
          {i === 0 && !folded && agents && <Team agents={agents} running={running} rows={rows} />}
        </Fragment>
      ))}
      {!lastReply && footer && <div className="usage">{footer}</div>}
    </>
  )
}
export const Messages = memo(function Messages({
  rows,
  running,
  superMode,
  agents,
  cwd,
  session,
  zoom,
}: Location & {
  rows: Entry[]
  agents?: AgentInfo[]
  status: string
  count: number
  running: boolean
  superMode?: boolean
}) {
  const last = rows.findLastIndex((e) => e.kind === 'user' && !e.parent)
  const results = new Map(rows.filter((e) => e.kind === 'result').map((e) => [e.toolId, e]))
  const tools = new Set(rows.filter((e) => e.kind === 'tool').map((e) => e.toolId))
  const teams = new Map<Entry, AgentInfo[]>()
  for (const agent of agents || []) {
    const i = rows.findIndex((r) => r.toolId && r.toolId === agent.toolId)
    const user =
      i < 0
        ? rows.findLast((r) => r.kind === 'user' && !!r.at && r.at <= agent.at)
        : rows.slice(0, i).findLast((r) => r.kind === 'user')
    if (user) teams.set(user, [...(teams.get(user) || []), agent])
  }
  const groups: Entry[][] = []
  for (const e of rows) {
    if (e.buffered) continue
    if (!groups.length || (e.kind === 'user' && !e.parent)) groups.push([])
    groups.at(-1)!.push(e)
  }
  return groups.map((group) => {
    const current = group[0] === rows[last]
    return (
      <div
        key={rowKey(group[0])}
        className="turnGroup"
        data-state={group[0].end?.status || (current && running ? 'running' : '')}
        data-ids={group
          .map((e) => e.uuid)
          .filter(Boolean)
          .join(' ')}
      >
        <TurnRows
          rows={group}
          results={results}
          tools={tools}
          agents={teams.get(group[0])}
          running={current && running}
          superMode={current ? superMode : undefined}
          cwd={cwd}
          session={session}
          zoom={zoom}
        />
      </div>
    )
  })
})
export function Approve({ a, id }: { a: Approval; id: string }) {
  const [issue, showIssue] = useState('')
  const [answers, set] = useState<Record<string, string>>({})
  const questions =
    a.tool === 'AskUserQuestion' && Array.isArray(a.input.questions)
      ? a.input.questions.filter((q) => typeof q?.question === 'string')
      : []
  async function send(allow: boolean) {
    showIssue('')
    try {
      await window.base.approve(id, a.requestId, allow, questions.length ? answers : undefined)
    } catch (e) {
      showIssue(String(e).replace(/^Error: (?:Error invoking remote method '[^']+': Error: )?/, ''))
    }
  }
  return (
    <section className="approve">
      <header>
        <ShieldQuestion />
        {questions.length
          ? 'Claude has a question'
          : a.tool === 'Write'
            ? 'Allow Claude to write this file?'
            : a.tool === 'Edit'
              ? 'Allow Claude to edit this file?'
              : ['Bash', 'PowerShell'].includes(a.tool)
                ? 'Run this command in ' + a.tool + '?'
                : 'Allow ' + a.tool + '?'}
      </header>
      {a.reason && <p>{a.reason}</p>}
      {questions.length ? (
        questions.map((q) => (
          <label key={q.question}>
            {q.question}
            {Array.isArray(q.options) &&
              q.options.map((o: any, i: number) => (
                <button
                  key={i}
                  title={String(o?.description || '')}
                  onClick={() => set({ ...answers, [q.question]: String(o?.label) })}
                >
                  {String(o?.label)}
                </button>
              ))}
            <input
              placeholder="Your answer"
              value={answers[q.question] || ''}
              onChange={(e) => set({ ...answers, [q.question]: e.target.value })}
            />
          </label>
        ))
      ) : (
        <div className="request">
          {Object.entries(a.input).map(([name, value]) => (
            <div key={name}>
              <small>{name.replaceAll('_', ' ')}</small>
              <pre>
                {typeof value === 'string' ? (
                  value
                ) : (
                  <Syntax lang="json" code={JSON.stringify(value, null, 2)} />
                )}{' '}
              </pre>
            </div>
          ))}
        </div>
      )}
      {issue && (
        <p className="ownerIssue" role="alert">
          {issue}
        </p>
      )}
      <footer>
        <button onClick={() => send(false)}>Deny</button>
        <button
          className="primary"
          disabled={questions.some((q) => !answers[q.question]?.trim())}
          onClick={() => send(true)}
        >
          {questions.length ? 'Reply' : 'Allow once'}
        </button>
      </footer>
    </section>
  )
}
