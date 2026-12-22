import { useState, useEffect, useRef, type ReactNode } from 'react'
import { FileCode2, FileArchive, FileImage, Folder, AppWindow, Globe, FileText } from 'lucide-react'
import type { FileInfo } from './files'
export function FileLink({ path, children }: { path: string; children?: ReactNode }) {
  const web = /^(https?:\/\/|localhost:\d+)/i.test(path)
  const file = path.replace(/(?::\d+(?::\d+)?|#L\d+(?:C\d+)?)$/i, '')
  const line = path.slice(file.length).match(/\d+/)?.[0]
  const Icon = web
    ? Globe
    : /\.(?:png|webp|gif|jpe?g)$/i.test(file)
      ? FileImage
      : /\.(zip|7z|rar|tar|gz)$/i.test(file)
        ? FileArchive
        : /\.(exe|msi|cmd|bat)$/i.test(file)
          ? AppWindow
          : /\.(txt|md|pdf|docx?)$/i.test(file)
            ? FileText
            : /\.\w+$/.test(file)
              ? FileCode2
              : Folder
  return (
    <button
      className="link reference"
      title={path}
      data-web={web ? path : undefined}
      data-file={!web ? file : undefined}
      data-line={line}
    >
      <Icon />
      {children || path}
    </button>
  )
}
const paths =
  /(?<![\p{L}\p{N}_.@-])(?:(?:https?:\/\/|localhost:\d+)[^\s<>"'()[\]]+|(?:[a-z]:[\\/]|\.{0,2}[\\/])?(?:[\p{L}\p{N}_.@-]+[\\/])+[\p{L}\p{N}_.@-]*(?::\d+(?::\d+)?|#L\d+)?|[\p{L}\p{N}_-]+\.(?:[cm]?[jt]sx?|py|rs|go|css|java|cpp|cs|rb|php|sh|ps1|toml|html|md|sql|txt|json|ya?ml|log|pdf|docx?|zip|rar|exe|png|gif|jpe?g|webp)(?::\d+(?::\d+)?|#L\d+)?\b)/giu
export function linked(text: string) {
  const nodes: ReactNode[] = []
  let from = 0
  if (text.length > 65536) return text
  for (const item of text.matchAll(paths)) {
    const path = item[0].replace(/[.,;:!?]+$/, '')
    if (!path || nodes.length >= 120) break
    nodes.push(text.slice(from, item.index), <FileLink key={item.index} path={path} />)
    from = item.index + path.length
  }
  return nodes.length ? [...nodes, text.slice(from)] : text
}
export function localUrl(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
export function LocalImage({ cwd, path, alt }: { cwd: string; path: string; alt?: string }) {
  const [data, set] = useState('')
  useEffect(() => {
    let live = true
    if (/\.(png|gif|jpe?g|webp)$/i.test(path) && !/^https?:/i.test(path))
      window.base
        .describe(cwd, path)
        .then((f) => window.base.previewFile(cwd, f.path))
        .then((v) => {
          if (live && v.image) set(v.image)
        })
        .catch(() => {})
    return () => {
      live = false
    }
  }, [cwd, path])
  return <FileLink path={path}>{data ? <img src={data} loading="lazy" alt={alt} /> : alt || path}</FileLink>
}
type Menu = { x: number; y: number; file: FileInfo; line?: number }
export function FileMenu({
  cwd,
  open,
  web,
  zoom,
  report,
}: {
  cwd: string
  open: (command: string) => void
  web: (url: string) => void
  zoom: (url: string, name: string) => void
  report: (s: string) => void
}) {
  const [menu, set] = useState<Menu>()
  const ref = useRef<HTMLDivElement>(null)
  const handlers = useRef({ open, web, zoom, report })
  handlers.current = { open, web, zoom, report }
  async function view(f: FileInfo, line?: number) {
    if (f.dir) return window.base.fileAction(cwd, f.path, 'reveal')
    if (/\.(png|gif|jpe?g|webp)$/i.test(f.path)) {
      const preview = await window.base.previewFile(cwd, f.path)
      if (preview.image) return handlers.current.zoom(preview.image, f.path)
    }
    handlers.current.open(JSON.stringify({ path: f.path, line }))
  }
  useEffect(() => {
    let rev = 0
    const hide = () => {
      rev++
      set(undefined)
    }
    const outside = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) hide()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && ref.current) {
        e.preventDefault()
        e.stopPropagation()
        hide()
      }
    }
    const act = async (e: MouseEvent) => {
      const context = e.type === 'contextmenu'
      const el = (e.target as Element).closest<HTMLElement>(context ? '[data-file]' : '.reference')
      if (!el) return
      e.preventDefault()
      if (el.dataset.web) return handlers.current.web(el.dataset.web)
      if (!el.dataset.file) return
      const id = ++rev
      try {
        const file = await window.base.describe(cwd, el.dataset.file)
        if (id !== rev) return
        const line = Number(el.dataset.line) || undefined
        if (context) set({ file, x: e.clientX, y: e.clientY, line })
        else await view(file, line)
      } catch {
        handlers.current.report('This path is unavailable or outside the current project.')
      }
    }
    document.addEventListener('click', act)
    document.addEventListener('contextmenu', act)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key, true)
    window.addEventListener('resize', hide)
    return () => {
      rev++
      document.removeEventListener('click', act)
      document.removeEventListener('contextmenu', act)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', hide)
    }
  }, [cwd])
  if (!menu) return null
  const { file: f, x, y, line } = menu
  const action = (a: Parameters<typeof window.base.fileAction>[2]) => window.base.fileAction(cwd, f.path, a)
  const copy = (value: string) => navigator.clipboard.writeText(value)
  return (
    <div
      ref={ref}
      role="menu"
      className="fileMenu"
      style={{
        left: Math.max(4, Math.min(x, innerWidth - 222)),
        top: Math.max(4, Math.min(y, innerHeight - 312)),
      }}
      onClick={() => set(undefined)}
    >
      {!f.dir && <button onClick={() => view(f, line)}>Open file</button>}
      {f.external && (
        <>
          <button onClick={() => action('default')}>Open in default application</button>
          <button onClick={() => action('with')}>Open with…</button>
        </>
      )}
      {!f.dir && <button onClick={() => action('save')}>Save as…</button>}
      <button onClick={() => copy(f.absolute)}>Copy absolute path</button>
      <button onClick={() => copy(f.path)}>Copy relative path</button>
      {f.copy && (
        <button
          onClick={async () => {
            const p = await window.base.previewFile(cwd, f.path)
            if (p.note) report(p.note)
            else await copy(p.text)
          }}
        >
          Copy file contents
        </button>
      )}
      <button onClick={() => action('reveal')}>Open in Explorer</button>
    </div>
  )
}
