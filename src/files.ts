import { lstat, open, opendir, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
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
  if (info.size > byteLimit) return large
  const handle = await open(path, 'r')
  try {
    const current = await handle.stat()
    if (!current.isFile() || current.dev !== info.dev || current.ino !== info.ino || current.nlink > 1)
      throw Error('This file changed. Refresh and try again.')
    const data = Buffer.alloc(byteLimit + 1)
    const { bytesRead } = await handle.read(data)
    if (bytesRead > byteLimit) return large
    if (!bytesRead) return { text: '', note: 'This file is empty.' }
    const bytes = data.subarray(0, bytesRead)
    const binary = { text: '', note: 'Preview is available for UTF-8 text files.' }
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
