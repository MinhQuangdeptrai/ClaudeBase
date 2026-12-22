import { Fragment, memo, useCallback, useEffect, useMemo, useState, useRef } from 'react'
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
import { Stats } from './Review'
import { covers } from './liveGit'
import type { Change, Git, FileBatch } from './shared'
import './files.css'

interface Props {
  current: boolean
  git?: Git
  refreshGit: () => void
  command?: string
  request?: number
  cwd: string
  attach: (file: string) => void
}

const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))
function decorations(git?: Git) {
  const direct = new Map<string, Change>(),
    folders = new Map<string, Change[]>(),
    deleted = new Map<string, Map<string, boolean>>()
  for (const change of git?.changes || []) {
    direct.set(change.path, change)
    let path = change.path
    while (path) {
      const dir = parentOf(path)
      if (dir) {
        if (!folders.has(dir)) folders.set(dir, [])
        folders.get(dir)!.push(change)
      }
      if (change.status === 'D') {
        if (!deleted.has(dir)) deleted.set(dir, new Map())
        deleted.get(dir)!.set(path, path !== change.path)
      }
      path = dir
    }
  }
  return { direct, folders, deleted }
}
type TreeProps = {
  ghost?: boolean
  expanded: Set<string>
  toggle: (path: string) => void
  changes: ReturnType<typeof decorations>
  versions: Map<string, number>
  cwd: string
  dir: string
  selected: string
  select: (file: string) => void
  filter: string
  revision: number
}

const Tree = memo(function Tree({
  cwd,
  dir,
  selected,
  select,
  filter,
  revision,
  ghost: deletedDir,
  versions,
  expanded,
  toggle,
  changes,
}: TreeProps) {
  const [page, setPage] = useState<FilePage>()
  const [failed, setFailed] = useState(false)
  const version = versions.get(dir)
  useEffect(() => {
    if (deletedDir) {
      setPage({ items: [], truncated: false })
      setFailed(false)
      return
    }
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
  }, [cwd, dir, revision, version, deletedDir])
  if (failed) return <p>Could not read folder. Check access and refresh.</p>
  if (!page) return <p>Loading…</p>
  const ghosts = changes.deleted.get(dir)
  const existing = ghosts ? new Set(page.items.map((i) => i.path)) : undefined
  const missing = ghosts
    ? [...ghosts]
        .filter(([path]) => !existing?.has(path))
        .map(([path, directory]) => ({ path, name: basename(path), directory, ghost: true }))
    : []
  const shown = [...page.items, ...missing].filter(
    (item) => expanded.has(item.path) || item.path.toLowerCase().includes(filter),
  )
  return (
    <>
      {!shown.length && <p>{filter ? 'No matching items' : 'Empty folder'}</p>}
      {shown.map((item) => {
        const open = expanded.has(item.path)
        const ghost = 'ghost' in item
        const change = changes.direct.get(item.path)
        const stats = change ? [change] : !open && item.directory ? changes.folders.get(item.path) : undefined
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
              disabled={ghost && !item.directory}
              title={
                item.path +
                (stats ? ' · Uncommitted changes' : '') +
                (change?.old ? ' · From ' + change.old : '')
              }
              aria-expanded={item.directory ? open : undefined}
              onClick={() => (item.directory ? toggle(item.path) : select(item.path))}
            >
              {item.directory ? <ChevronRight className="file-arrow" /> : <span className="file-arrow" />}
              <Icon />
              <span className="truncate">{item.name}</span>
              {(stats || change) && (
                <span className="treeStats">
                  {change && <small>{change.status === '??' ? 'U' : change.status}</small>}
                  {change?.binary ? <small>Binary</small> : stats && <Stats items={stats} />}
                </span>
              )}
            </button>
            {open && item.directory && (
              <div className="file-subtree">
                <Tree
                  cwd={cwd}
                  dir={item.path}
                  expanded={expanded}
                  toggle={toggle}
                  changes={changes}
                  versions={versions}
                  ghost={ghost}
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
  // Retain per-tab selections while hidden. Only the current workspace is watched.
  return <ProjectFiles key={props.cwd} {...props} />
}

function ProjectFiles({ cwd, attach, command, request, current, git, refreshGit }: Props) {
  const [revision, refresh] = useState(0)
  const [filter, setFilter] = useState('')
  const [selected, choose] = useState('')
  const changes = useMemo(() => decorations(git), [git])
  const [expanded, setExpanded] = useState(new Set<string>())
  const toggle = useCallback(
    (path: string) =>
      setExpanded((old) => {
        const next = new Set(old)
        if (!next.delete(path)) next.add(path)
        return next
      }),
    [],
  )
  const [manual, manualOnly] = useState(false)
  const [versions, bump] = useState(new Map<string, number>())
  const [previewVersion, updatePreview] = useState(0)
  const ids = useRef(new Map<string, string>())
  const folders = useRef(expanded)
  folders.current = expanded
  const focus = useRef(selected)
  focus.current = selected
  useEffect(() => {
    if (!current) return
    const targets = [...expanded, selected].filter(Boolean).slice(-512)
    let live = true
    const tracked = ids.current
    for (const key of tracked.keys()) if (!targets.includes(key)) tracked.delete(key)
    const missing = targets.filter((p) => !tracked.has(p))
    if (missing.length)
      void window.base.fileIds(cwd, missing).then((rows) => {
        if (live) for (const [path, id] of rows) tracked.set(path, id)
      })
    return () => {
      live = false
    }
  }, [selected, expanded, current, cwd, revision])
  useEffect(() => {
    if (!current) return
    let live = true,
      queue = Promise.resolve()
    async function apply({ paths, reset, failed }: FileBatch) {
      if (!live) return
      if (failed) {
        manualOnly(true)
        return
      }
      if (reset) {
        refresh((n) => n + 1)
        return
      }
      if (!paths.length) return
      const tracked = ids.current
      const touched = (path: string) => paths.some((p) => covers(path, p))
      if ([...tracked.keys()].some(touched)) {
        const candidates = new Map(await window.base.fileIds(cwd, paths))
        if (!live) return
        const moved = new Map<string, string>()
        for (const [old, id] of tracked) {
          if (!paths.includes(old)) continue
          const same = candidates.get(old)
          if (same) {
            tracked.set(old, same)
            continue
          }
          const newPath = [...candidates].find(([, value]) => value === id)?.[0]
          if (newPath) moved.set(old, newPath)
        }
        if (moved.size) {
          const relocate = (path: string) => {
            for (const [from, to] of moved) if (covers(path, from)) return to + path.slice(from.length)
            return path
          }
          ids.current = new Map([...tracked].map(([path, id]) => [relocate(path), id]))
          setExpanded((old) => new Set([...old].map(relocate)))
          choose(relocate)
        }
      }
      if (touched(focus.current)) updatePreview((n) => n + 1)
      bump((old) => {
        const next = new Map([...old].filter(([key]) => !key || folders.current.has(key)))
        for (const dir of new Set(paths.map(parentOf)))
          if (!dir || folders.current.has(dir)) next.set(dir, (old.get(dir) || 0) + 1)
        return next
      })
    }
    const off = window.base.onFiles((batch) => {
      if (batch.cwd === cwd)
        queue = queue
          .then(() => apply(batch))
          .catch(() => {
            if (live) manualOnly(true)
          })
    })
    manualOnly(false)
    void window.base
      .watchFiles(cwd)
      .then(() => {
        if (live) refresh((n) => n + 1)
      })
      .catch(() => {
        if (live) manualOnly(true)
      })
    return () => {
      live = false
      off()
      void window.base.watchFiles(null)
    }
  }, [cwd, current])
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
  }, [cwd, selected, revision, previewVersion])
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
          <button
            className="icon"
            title="Refresh files"
            onClick={() => {
              refresh(revision + 1)
              refreshGit()
            }}
          >
            <RefreshCw />
          </button>
        </div>
      )}
      {manual && <p>Live updates unavailable. Use Refresh files.</p>}
      <div className="file-tree" hidden={large} aria-label={basename(cwd)}>
        <Tree
          cwd={cwd}
          dir=""
          versions={versions}
          expanded={expanded}
          toggle={toggle}
          changes={changes}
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
