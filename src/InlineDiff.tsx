import { memo, useMemo, useState } from 'react'
import { Copy, Check } from 'lucide-react'
import hljs from 'highlight.js/lib/common'
import { diffRows } from './diffRows'
import './inlineDiff.css'
export function CopyText({ value, label = 'Copy' }: { value: string; label?: string }) {
  const [ok, set] = useState(false)
  return (
    <button
      className="icon"
      title={ok ? 'Copied' : label}
      onClick={async () => {
        await window.base.copyText(value)
        set(true)
        setTimeout(() => set(false), 1300)
      }}
    >
      {ok ? <Check /> : <Copy />}
    </button>
  )
}

import lua from 'highlight.js/lib/languages/lua'
hljs.registerLanguage('lua', lua)
hljs.registerAliases('luau', { languageName: 'lua' })
export function Syntax({ code, lang }: { code: string; lang: string }) {
  // Only highlight.js escaped output is inserted. Markdown HTML remains disabled.
  let html = ''
  if (lang && code.length < 32000 && hljs.getLanguage(lang))
    try {
      const key = lang + '\0' + code
      html = highlights.get(key) ?? hljs.highlight(code, { language: lang, ignoreIllegals: true }).value
      if (html.length < 100000) {
        highlights.set(key, html)
        if (highlights.size > 48) highlights.delete(highlights.keys().next().value!)
      }
    } catch {}

  return html ? <code dangerouslySetInnerHTML={{ __html: html }} /> : <code>{code}</code>
}
export const extension = (file: string) => file.split('.').pop()?.toLowerCase() || ''
const highlights = new Map<string, string>()

const page = 80
export const InlineDiff = memo(function InlineDiff({ file, patch }: { file: string; patch: string }) {
  const { rows, digits } = useMemo(() => {
    const rows = diffRows(patch)
    const last = rows.reduce((n, r) => Math.max(n, r.old ?? 0, r.next ?? 0), 0)
    return { rows, digits: Math.max(3, String(last).length) }
  }, [patch])
  const [expanded, show] = useState<{ patch: string; count: number }>()
  const limit = expanded?.patch === patch ? expanded.count : page
  const lang = extension(file)
  if (!rows.length) return <pre>{patch}</pre>
  return (
    <section className="inlineDiff">
      <div className="diffBar">
        <span>{lang || 'text'}</span>
        {limit > page && <button onClick={() => show(undefined)}>Collapse</button>}
        <CopyText value={patch} label="Copy diff" />
      </div>
      <div className="diffViewport" tabIndex={0} aria-label="Unified diff">
        <div className="diffGrid" style={{ '--digits': digits + 'ch' } as React.CSSProperties}>
          {rows.slice(0, limit).map(({ mark, text, old, next }, index) =>
            mark ? (
              <div
                key={index}
                className={'diffLine ' + (mark === '+' ? 'add' : mark === '-' ? 'del' : 'context')}
              >
                <span className="oldLine">{old}</span>
                <span className="newLine">{next}</span>
                <b>{mark}</b>
                <Syntax code={text} lang={lang} />
              </div>
            ) : (
              <div className="diffBreak" key={index}>
                {text}
              </div>
            ),
          )}
        </div>
      </div>
      {rows.length > limit && (
        <button className="diffMore" onClick={() => show({ patch, count: limit + 200 })}>
          Show {Math.min(200, rows.length - limit)} more · {rows.length - limit} remaining
        </button>
      )}
    </section>
  )
})
