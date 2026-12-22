import { Fragment, memo, useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  ChevronRight,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  Maximize2,
  Minimize2,
  Paperclip,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import hljs from 'highlight.js/lib/common'
import type { FilePage, FilePreview } from './files'
import { basename } from './state'
import './files.css'

interface Props {
  command?: string
  request?: number
  cwd: string
  attach: (file: string) => void
}

type TreeProps = {
  cwd: string
  dir: string
  selected: string
  select: (file: string) => void
  filter: string
  revision: number
}

const Tree = memo(function Tree({ cwd, dir, selected, select, filter, revision }: TreeProps) {
  const [page, setPage] = useState<FilePage>()
  const [failed, setFailed] = useState(false)
  const [expanded, setExpanded] = useState(new Set<string>())
  useEffect(() => {
    let live = true
    setFailed(false)
    window.base.listFiles(cwd, dir).then(
      (value) => {
        if (live) setPage(value)
      },
      () => {
        if (live) setFailed(true)
      },
    )
    return () => {
      live = false
    }
  }, [cwd, dir, revision])
  if (failed) return <p>Could not read folder. Check access and refresh.</p>
  if (!page) return <p>Loading…</p>
  function toggle(path: string) {
    const next = new Set(expanded)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    setExpanded(next)
  }
  const shown = page.items.filter(
    (item) => expanded.has(item.path) || item.path.toLowerCase().includes(filter),
  )
  return (
    <>
      {!shown.length && <p>{filter ? 'No matching items' : 'Empty folder'}</p>}
      {shown.map((item) => {
        const open = expanded.has(item.path)
        const Icon = item.directory
          ? open
            ? FolderOpen
            : Folder
          : /\.(?:[cm]?[tj]sx?|py|json|css|html|go|rs|java|cpp|cs|rb|php|sh|ps1)$/i.test(item.name)
            ? FileCode2
            : FileText
        return (
          <Fragment key={item.path}>
            <button
              className={'file-entry ' + (selected === item.path ? 'selected' : '')}
              data-file={item.path}
              title={item.path}
              aria-expanded={item.directory ? open : undefined}
              onClick={() => (item.directory ? toggle(item.path) : select(item.path))}
            >
              {item.directory ? <ChevronRight className="file-arrow" /> : <span className="file-arrow" />}
              <Icon />
              <span className="truncate">{item.name}</span>
            </button>
            {open && item.directory && (
              <div className="file-subtree">
                <Tree
                  cwd={cwd}
                  dir={item.path}
                  selected={selected}
                  select={select}
                  filter={filter}
                  revision={revision}
                />
              </div>
            )}
          </Fragment>
        )
      })}
      {page.truncated && (
        <p>
          Showing the first {page.items.length.toLocaleString()} entries. Use the terminal to see the rest.
        </p>
      )}
    </>
  )
})

function Preview({ file, text }: { file: string; text: string }) {
  const html = useMemo(() => {
    const ext = file.split('.').pop()?.toLowerCase()
    const language = ext === 'tsx' ? 'typescript' : ext === 'jsx' ? 'javascript' : ext
    if (language && text.length < 32000 && hljs.getLanguage(language)) {
      try {
        return hljs.highlight(text, { language, ignoreIllegals: true }).value
      } catch {}
    }
  }, [file, text])
  // Render only highlight.js escaped markup, never raw project HTML.
  return <pre>{html ? <code dangerouslySetInnerHTML={{ __html: html }} /> : <code>{text}</code>}</pre>
}

export function FileView(props: Props) {
  // Immediately drop previews and expansion state when switching workspaces.
  return <ProjectFiles key={props.cwd} {...props} />
}

function ProjectFiles({ cwd, attach, command, request }: Props) {
  const [revision, refresh] = useState(0)
  const [filter, setFilter] = useState('')
  const [selected, choose] = useState('')
  const [preview, show] = useState<FilePreview>()
  const [large, maximize] = useState(false)
  const [line, setLine] = useState<number>()
  useEffect(() => {
    if (command) {
      const target = JSON.parse(command)
      show(undefined)
      choose(target.path)
      setLine(target.line)
      refresh((i) => i + 1)
    }
  }, [request])
  useEffect(() => {
    if (preview && line) document.querySelector('.file-preview mark')?.scrollIntoView({ block: 'center' })
  }, [preview, line])
  const select = useCallback(
    (file: string) => {
      setLine(undefined)
      if (file !== selected) show(undefined)
      choose(file)
      if (!file) maximize(false)
    },
    [selected],
  )
  useEffect(() => {
    if (!selected) return
    let live = true
    window.base.previewFile(cwd, selected).then(
      (result) => {
        if (live) show(result)
      },
      () => {
        if (live) show({ text: '', note: 'Unable to open this file. Refresh the project tree.' })
      },
    )
    return () => {
      live = false
    }
  }, [cwd, selected, revision])
  return (
    <div className="file-view">
      {!large && (
        <div className="file-search">
          <Search />
          <input
            aria-label="Filter visible files"
            type="search"
            placeholder="Filter visible files"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <button className="icon" title="Refresh files" onClick={() => refresh(revision + 1)}>
            <RefreshCw />
          </button>
        </div>
      )}
      <div className="file-tree" hidden={large} aria-label={basename(cwd)}>
        <Tree
          cwd={cwd}
          dir=""
          selected={selected}
          select={select}
          filter={filter.trim().toLowerCase()}
          revision={revision}
        />
      </div>
      {selected && (
        <section data-file={selected} className={'file-preview ' + (large ? 'maximized' : '')}>
          <header>
            <span className="truncate" title={selected}>
              {selected}
            </span>
            {preview?.text && (
              <button className="icon" title="Reference in prompt" onClick={() => attach(selected)}>
                <Paperclip />
              </button>
            )}
            <button className="icon" title="Open in editor" onClick={() => window.base.edit(cwd, selected)}>
              <ArrowUpRight />
            </button>
            <button
              className="icon"
              title={large ? 'Show tree' : 'Expand preview'}
              onClick={() => maximize(!large)}
            >
              {large ? <Minimize2 /> : <Maximize2 />}
            </button>
            <button className="icon" title="Close preview" onClick={() => select('')}>
              <X />
            </button>
          </header>
          {!preview ? (
            <p>Loading…</p>
          ) : preview.image ? (
            <img
              alt={selected}
              src={preview.image}
              style={{ maxHeight: '100%', minHeight: 0, objectFit: 'contain' }}
            />
          ) : preview.note ? (
            <p>{preview.note}</p>
          ) : line ? (
            <pre>
              {preview.text.split('\n').map((s, i) => (
                <div key={i}>{i + 1 === line ? <mark>{s || ' '}</mark> : s || ' '}</div>
              ))}
            </pre>
          ) : (
            <Preview key={selected} file={selected} text={preview.text} />
          )}
        </section>
      )}
    </div>
  )
}
