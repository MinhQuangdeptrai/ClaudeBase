import { watch } from 'node:fs'
import type { FileBatch } from './shared'
import { lstat, open, opendir, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, sep, resolve } from 'node:path'
import { resolveFile } from './workspace.js'
import { redact } from './redact.js'

export interface FileItem {
  name: string
  path: string
  directory: boolean
}
export interface FilePage {
  items: FileItem[]
  truncated: boolean
}
export interface FilePreview {
  text: string
  note?: string
  image?: string
}

const countLimit = 2000
const byteLimit = 256 * 1024
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
const unsafeName =
  /^(?:\.git|(?:con|prn|aux|nul|com\d|lpt\d)(?:\..*)?)$|[. ]$|[:\\/\x00-\x1f\u202a-\u202e\u2066-\u2069]/i
const credentials =
  /^(?:\.env(?:\..*)?|\.npmrc|\.pypirc|\.netrc|\.git-credentials|\.mcp\.json|\.?credentials(?:\..*)?|\.?secrets?(?:\..*)?|id_(?:rsa|ed25519|ecdsa|dsa)|.*\.(?:pfx|p12|pem|key|jks|kdbx))$/i

function parts(value: string) {
  if (typeof value !== 'string' || value.length > 32768) throw Error('Invalid project path.')
  const names = value === '' ? [] : value.split(/[\\/]/)
  if (names.some((name) => !name || unsafeName.test(name))) throw Error('Invalid project path.')
  return names
}

// Skip links even if their targets happen to be in the project. This also
// prevents recursive directory cycles and out-of-tree reads via junctions.
async function directory(cwd: string, names: string[]) {
  const root = await realpath(cwd)
  let current = root
  for (const name of names) {
    current = join(current, name)
    const entry = await lstat(current)
    if (!entry.isDirectory() || entry.isSymbolicLink()) throw Error('Choose a regular project folder.')
  }
  const actual = await realpath(current)
  const path = relative(root, actual)
  if (isAbsolute(path) || path === '..' || path.startsWith('..' + sep)) throw Error('Outside this project.')
  return actual
}

export async function listFiles(cwd: string, relativeDir: string): Promise<FilePage> {
  const names = parts(relativeDir)
  const dir = await opendir(await directory(cwd, names))
  const items: FileItem[] = []
  let truncated = false
  for await (const entry of dir) {
    if ((!entry.isDirectory() && !entry.isFile()) || unsafeName.test(entry.name)) continue
    if (items.length === countLimit) {
      truncated = true
      break
    }
    items.push({
      directory: entry.isDirectory(),
      name: entry.name,
      path: [...names, entry.name].join('/'),
    })
  }
  items.sort((a, b) => Number(b.directory) - Number(a.directory) || collator.compare(a.name, b.name))
  return { items, truncated }
}

export async function previewFile(cwd: string, file: string): Promise<FilePreview> {
  const names = parts(file)
  const name = names.pop()
  if (!name) throw Error('Select a project file.')
  const dir = await directory(cwd, names)
  const info = await lstat(join(dir, name))
  if (!info.isFile() || info.isSymbolicLink()) throw Error('Choose a regular project file.')
  const path = await resolveFile(cwd, file)
  // Recheck canonical names to cover Windows short-name aliases.
  const canonical = parts(relative(await realpath(cwd), path))
  if (
    credentials.test(canonical.at(-1)!) ||
    canonical.some((part) => /^\.(?:aws|ssh|gnupg|kube|azure)$/i.test(part)) ||
    /(?:^|\/)\.claude\/settings(?:\.local)?\.json$/i.test(canonical.join('/')) ||
    info.nlink > 1
  )
    return { text: '', note: 'Private or linked file. Review it in your editor.' }
  const large = { text: '', note: 'This file exceeds the 256 KiB preview limit. Open it in your editor.' }
  const image = /\.(png|jpe?g|gif|webp)$/i.exec(name)?.[1].toLowerCase()
  const limit = image ? 8388608 : byteLimit
  if (info.size > limit) return image ? { text: '', note: 'Image exceeds 8 MiB.' } : large
  const handle = await open(path, 'r')
  try {
    const current = await handle.stat()
    if (!current.isFile() || current.dev !== info.dev || current.ino !== info.ino || current.nlink > 1)
      throw Error('This file changed. Refresh and try again.')
    const data = Buffer.alloc(limit + 1)
    const { bytesRead } = await handle.read(data)
    if (bytesRead > limit) return large
    if (!bytesRead) return { text: '', note: 'This file is empty.' }
    const bytes = data.subarray(0, bytesRead)
    const binary = { text: '', note: 'Preview is available for UTF-8 text files.' }
    if (image)
      return {
        text: '',
        image: 'data:image/' + (image === 'jpg' ? 'jpeg' : image) + ';base64,' + bytes.toString('base64'),
      }
    if (bytes.includes(0)) return binary
    try {
      return { text: redact(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) }
    } catch {
      return binary
    }
  } finally {
    await handle.close()
  }
}
export async function describe(cwd: string, input: string) {
  if (!input || input.length > 32768 || /^[\\/]{2}|[\0-\x1f]/.test(input)) throw Error('Invalid file link.')
  const path = relative(cwd, resolve(cwd, input)).split(sep).join('/')
  const names = parts(path)
  const name = names.pop()
  if (!name) throw Error('Select a file or subfolder.')
  const folder = await directory(cwd, names)
  const info = await lstat(join(folder, name))
  const dir = info.isDirectory()
  if (info.isSymbolicLink() || (!dir && !info.isFile())) throw Error('Link unavailable.')
  const absolute = dir ? await directory(cwd, [...names, name]) : await resolveFile(cwd, path)
  const external = !dir && /\.(?:txt|log|md|pdf|png|jpe?g|webp|gif|bmp|json|csv|zip)$/i.test(absolute)
  const copy =
    !dir &&
    info.size <= byteLimit &&
    !/\.(png|jpg|jpeg|gif|webp|zip|exe|pdf)$/i.test(name) &&
    !credentials.test(name) &&
    info.nlink === 1
  return { path, absolute, dir, external, copy }
}
export type FileInfo = Awaited<ReturnType<typeof describe>>

export function projectPaths(paths: string[]) {
  if (!Array.isArray(paths) || !paths.length || paths.length > 512) throw Error('Invalid project batch')
  return paths.map((path) => {
    if (!path) throw Error('Missing project path')
    return parts(path).join('/')
  })
}
// Only identify selected/expanded paths and rename candidates. Never traverse links.
export async function fileIds(cwd: string, paths: string[]) {
  const output: [string, string][] = []
  for (let i = 0; i < paths.length; i += 12)
    await Promise.all(
      paths.slice(i, i + 12).map(async (path) => {
        try {
          const names = parts(path),
            name = names.pop()!
          const entry = await lstat(join(await directory(cwd, names), name), { bigint: true })
          if (entry.ino && (entry.isDirectory() || (entry.isFile() && entry.nlink === 1n)))
            output.push([path, entry.dev + ':' + entry.ino])
        } catch {
          /* Missing or inaccessible path. */
        }
      }),
    )
  return output
}
export function watchProject(cwd: string, send: (batch: FileBatch) => void) {
  const paths = new Set<string>()
  let reset = false,
    index = false,
    closed = false,
    started = 0,
    timer: ReturnType<typeof setTimeout> | undefined
  function flush() {
    if (closed) return
    send({ cwd, paths: [...paths], reset, index })
    started = 0
    paths.clear()
    reset = index = false
  }
  const watcher = watch(cwd, { recursive: true, persistent: false }, (_, value) => {
    if (closed) return
    const path = value?.replaceAll('\\', '/')
    if (!path) reset = true
    else if (/^\.git(?:\/|$)/i.test(path)) {
      if (!/^\.git(?:\/(?:index|HEAD|packed-refs|refs\/heads\/.+))?$/i.test(path) || path.endsWith('.lock'))
        return
      index = true
    } else {
      if (path.split('/').some((part) => !part || unsafeName.test(part))) return
      if (paths.size < 512) paths.add(path)
      else reset = true
      if (/(?:^|\/)(\.gitignore|\.gitattributes)$/.test(path)) index = true
    }
    started ||= Date.now()
    clearTimeout(timer)
    timer = setTimeout(flush, Math.min(240, Math.max(0, started + 950 - Date.now())))
  })
  function close() {
    if (!closed) {
      closed = true
      clearTimeout(timer)
      watcher.close()
    }
  }
  watcher.on('error', () => {
    if (!closed) send({ cwd, paths: [], failed: true })
    close()
  })
  return close
}
