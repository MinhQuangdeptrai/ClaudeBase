import { memo, useState, useRef, useEffect, isValidElement, type ReactNode } from 'react'
import { thumbnail } from './attachments'
import type { Picture } from './shared'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import hljs from 'highlight.js/lib/common'
import {
  Check,
  Copy,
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
export function CopyText({ value }: { value: string }) {
  const [ok, set] = useState(false)
  return (
    <button
      className="icon"
      title={ok ? 'Copied' : 'Copy'}
      onClick={async () => {
        await navigator.clipboard.writeText(value)
        set(true)
        setTimeout(() => set(false), 1300)
      }}
    >
      {ok ? <Check /> : <Copy />}
    </button>
  )
}
function Code({ children }: { children?: ReactNode }) {
  const props: any = isValidElement<any>(children) ? children.props : {}
  const lang = (props.className || '').replace('language-', '')
  const code = String(props.children ?? '').replace(/\n$/, '')
  // Only highlight.js escaped output is inserted. Markdown HTML remains disabled.
  let html = ''
  if (lang && code.length < 32000 && hljs.getLanguage(lang))
    try {
      html = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value
    } catch {}
  return (
    <section className="code">
      <header>
        {lang || 'text'}
        <CopyText value={code} />
      </header>
      <pre>{html ? <code dangerouslySetInnerHTML={{ __html: html }} /> : <code>{code}</code>}</pre>
    </section>
  )
}
const Prose = memo(function Prose({ value, cwd }: { value: string; cwd: string }) {
  return (
    <div className="prose">
      <Markdown
        remarkPlugins={[gfm]}
        skipHtml
        components={{
          pre: Code,
          img: ({ alt }) => <span>{alt}</span>,
          table: ({ children }) => (
            <div className="scroll">
              <table>{children}</table>
            </div>
          ),
          a: ({ href, children }) =>
            !href || /^(https?:|mailto:|#|\/\/)/i.test(href || '') ? (
              <span title={href}>
                {children} {href && <CopyText value={href} />}
              </span>
            ) : (
              <button
                className="link"
                onClick={() => window.base.edit(cwd, decodeURIComponent(href.split('#')[0]))}
              >
                {children}
                <ExternalLink />
              </button>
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
    : ([Wrench, e.tool || 'Tool result', ''] as const)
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
const Row = memo(function Row({ e, result, cwd, session, zoom }: Location & { e: Entry; result?: Entry }) {
  if (e.kind === 'user')
    return (
      <div className="user">
        <div className="bubble">
          {!!e.pictures?.length && (
            <div className="sentPhotos">
              {e.pictures.map((p, i) => (
                <PhotoView key={i} picture={p} session={session} cwd={cwd} zoom={zoom} />
              ))}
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
      <article>
        <header>
          <i className="mark" />
          {e.parent ? 'Subagent' : 'Claude Code'}
          <CopyText value={e.text} />
        </header>
        <Prose value={e.text} cwd={cwd} />
      </article>
    )
  if (e.kind === 'error' || e.kind === 'notice')
    return (
      <div className={'note ' + e.kind}>
        {e.kind === 'error' && <AlertCircle />}
        <span>{e.text}</span>
      </div>
    )
  const { Icon, label, info, file } = summary(e)
  const outcome = result || (e.kind === 'result' ? e : undefined)
  return (
    <details className={'tool ' + (e.parent ? 'child' : '')}>
      <summary>
        <ChevronRight />
        <Icon />
        <b>{label}</b>
        <span className="truncate">{file ? basename(file) : info}</span>
        {outcome && (outcome.failed ? <AlertCircle className="red" /> : <Check className="green" />)}
      </summary>
      {file && (
        <button className="link" onClick={() => window.base.edit(cwd, file)}>
          <ExternalLink />
          {file}
        </button>
      )}
      {e.kind === 'tool' && <pre>{e.text}</pre>}
      {outcome && (
        <>
          <header>
            {outcome.failed ? 'Failed' : 'Result'}
            <CopyText value={outcome.text} />
          </header>
          <pre>{outcome.text || 'No text returned'}</pre>
        </>
      )}
    </details>
  )
})
const keys = new WeakMap<Entry, number>()
let sequence = 0
function rowKey(e: Entry) {
  if (!keys.has(e)) keys.set(e, ++sequence)
  return keys.get(e)
}
export const Messages = memo(function Messages({
  rows,
  cwd,
  session,
  zoom,
}: Location & { rows: Entry[]; count: number }) {
  const results = new Map(rows.filter((e) => e.kind === 'result').map((e) => [e.toolId, e]))
  const tools = new Set(rows.filter((e) => e.kind === 'tool').map((e) => e.toolId))
  return rows.map((e) =>
    e.kind === 'result' && tools.has(e.toolId) ? null : (
      <Row
        key={rowKey(e)}
        e={e}
        cwd={cwd}
        session={session}
        zoom={zoom}
        result={e.kind === 'tool' ? results.get(e.toolId) : undefined}
      />
    ),
  )
})
export function Approve({ a, id }: { a: Approval; id: string }) {
  const [answers, set] = useState<Record<string, string>>({})
  const questions =
    a.tool === 'AskUserQuestion' && Array.isArray(a.input.questions)
      ? a.input.questions.filter((q) => typeof q?.question === 'string')
      : []
  const send = (allow: boolean) =>
    window.base.approve(id, a.requestId, allow, questions.length ? answers : undefined)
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
              <pre>{typeof value === 'string' ? value : JSON.stringify(value, null, 2)}</pre>
            </div>
          ))}
        </div>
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
