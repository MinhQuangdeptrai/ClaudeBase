import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { open, realpath, stat } from 'node:fs/promises'
import { basename, delimiter, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { Worker } from 'node:worker_threads'
import type { Git, History, Session } from './shared.js'
import { redact } from './redact.js'
import type { HistoryRequest } from './history-worker.js'

// SDK transcript reconstruction is CPU intensive. One worker per request lets us
// discard superseded searches and release the entire transcript heap on exit.
let searchWorker: Worker | undefined
let reader: Worker | undefined
let expire: NodeJS.Timeout | undefined
let sequence = 0
const jobs = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>()
function fromTranscript<T>(request: HistoryRequest): Promise<T> {
  clearTimeout(expire)
  if (!reader) {
    const current = (reader = new Worker(new URL('./history-worker.mjs', import.meta.url), {
      workerData: { reader: true },
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 512 },
    }))
    const fail = () => {
      if (current !== reader) return
      reader = undefined
      for (const job of jobs.values()) job.reject(Error('Transcript read interrupted. Refresh to retry.'))
      jobs.clear()
    }
    current.once('error', fail)
    current.once('exit', fail)
    current.on('message', ({ id, error, value }) => {
      if (current !== reader) return
      const job = jobs.get(id)
      jobs.delete(id)
      if (error) job?.reject(Error(error))
      else job?.resolve(value)
      if (!jobs.size)
        expire = setTimeout(() => {
          reader = undefined
          void current.terminate()
        }, 15000)
    })
  }
  return new Promise((resolve, reject) => {
    const id = ++sequence
    jobs.set(id, { resolve, reject })
    reader!.postMessage({ id, request })
  })
}
function read<T>(request: HistoryRequest): Promise<T> {
  if (import.meta.url.endsWith('.ts')) {
    return import('./history-worker.js').then((module) => module.handle(request) as Promise<T>)
  }
  if (request.action === 'history' || request.action === 'picture') return fromTranscript<T>(request)
  return new Promise((accept, reject) => {
    const worker = new Worker(new URL('./history-worker.mjs', import.meta.url), {
      workerData: request,
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 512 },
    })
    if (request.action === 'sessions' && request.search) {
      void searchWorker?.terminate()
      searchWorker = worker
    }
    worker.once('message', ({ error, value }) => (error ? reject(new Error(error)) : accept(value)))
    worker.once('error', reject)
    worker.once('exit', () => {
      if (searchWorker === worker) searchWorker = undefined
      reject(new Error('Transcript read interrupted. Refresh to retry.'))
    })
  })
}

export function sessions(cwd: string, search = ''): Promise<Session[]> {
  return read({ action: 'sessions', cwd, search })
}
export function history(cwd: string, id: string, offset: number): Promise<History> {
  return read({ action: 'history', cwd, id, offset })
}
export function picture(cwd: string, id: string, message: string, index: number): Promise<string> {
  return read({ action: 'picture', cwd, id, message, index })
}
export function rename(cwd: string, id: string, title: string): Promise<void> {
  return read({ action: 'rename', cwd, id, title })
}

function inside(cwd: string, target: string) {
  const path = relative(cwd, target)
  if (!path || isAbsolute(path) || path === '..' || path.startsWith('..' + sep))
    throw new Error('Choose a file inside the workspace.')
  return path
}

function projectPath(cwd: string, path: string) {
  if (
    typeof path !== 'string' ||
    !path ||
    /[\x00-\x1f]/.test(path) ||
    /^[\\/]{2}/.test(path) ||
    /:(?![\\/])/.test(path) ||
    /(?:^|[\\/])(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$|[\\/])/i.test(path)
  )
    throw new Error('Invalid file path.')
  const full = resolve(cwd, path)
  inside(cwd, full)
  return full
}

export async function resolveFile(cwd: string, path: string): Promise<string> {
  const full = projectPath(cwd, path)
  const [root, file] = await Promise.all([realpath(cwd), realpath(full)])
  inside(root, file)
  if (!(await stat(file)).isFile()) throw new Error('Choose a regular file.')
  return file
}

const execute = promisify(execFile)
function gitBinary() {
  const exe = process.platform === 'win32' ? 'git.exe' : 'git'
  for (const dir of (process.env.PATH || process.env.Path || '').split(delimiter)) {
    if (isAbsolute(dir) && !/^[\\/]{2}/.test(dir) && existsSync(join(dir, exe))) return join(dir, exe)
  }
  throw Object.assign(new Error('Git is unavailable.'), { code: 'ENOENT' })
}
export async function runGit(cwd: string, ...args: string[]) {
  return executeGit(cwd, args, 'utf8')
}
export async function gitBlob(cwd: string, spec: string) {
  return Buffer.from(await executeGit(cwd, ['cat-file', 'blob', spec], 'latin1'), 'latin1')
}
async function executeGit(cwd: string, args: string[], encoding: BufferEncoding) {
  // Keep process cwd independent of the project so Windows cannot select a
  // git.exe dropped into the open folder. Pathspecs must remain literal.
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    GIT_NO_LAZY_FETCH: '1',
    LC_ALL: 'C',
  }
  // Shells started by development tools can point Git at a different checkout.
  for (const key of Object.keys(env)) {
    if (
      /^GIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|EXTERNAL_DIFF|CONFIG.*)$/i.test(
        key,
      ) ||
      /(?:TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|ACCESS_KEY|PRIVATE_KEY)$/i.test(key)
    )
      delete env[key]
  }
  const result = await execute(
    gitBinary(),
    [
      '--no-optional-locks',
      '--literal-pathspecs',
      '-c',
      'core.fsmonitor=false',
      '-c',
      'core.quotePath=false',
      '-C',
      cwd,
      ...args,
    ],
    {
      windowsHide: true,
      encoding,
      maxBuffer: 4 * 1024 * 1024,
      timeout: 15000,
      env,
    },
  )
  return result.stdout
}

const status = [
  'status',
  '--porcelain=v1',
  '-z',
  '--no-renames',
  '--untracked-files=all',
  '--ignore-submodules=all',
]
export async function git(cwd: string, paths = ['.']): Promise<Git> {
  try {
    // Porcelain v1 -z returns repository-relative paths even in a subdirectory.
    const [output, prefix] = await Promise.all([
      runGit(cwd, ...status, '-b', '--', ...paths),
      runGit(cwd, 'rev-parse', '--show-prefix'),
    ])
    const base = prefix.replace(/\r?\n$/, '')
    const [head, ...lines] = output.split('\0')
    const branch = head.replace(/^## (?:No commits yet on |Initial commit on )?/, '').split('...')[0]
    const changes = lines
      .filter((line) => line && line.slice(3).startsWith(base))
      .map((line) => ({ status: line.slice(0, 2).trim(), path: line.slice(3 + base.length) }))
    return { branch, changes }
  } catch (error) {
    const e = error as { code?: string; stderr?: string }
    const note =
      e.code === 'ENOENT'
        ? 'Git is unavailable. Install Git and restart ClaudeBase.'
        : e.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
          ? 'Too many changes to display. Inspect with Git.'
          : e.stderr?.includes('not a git repository')
            ? 'This folder is not a Git repository.'
            : 'Could not read Git status. Check the repository in your terminal.'
    return { branch: '', changes: [], note }
  }
}

async function previewNewFile(cwd: string, path: string) {
  const file = await open(await resolveFile(cwd, path), 'r')
  try {
    const bytes = Buffer.alloc(256 * 1024 + 1)
    const { bytesRead } = await file.read(bytes)
    if (bytesRead === bytes.length)
      return 'New file exceeds the 256 KiB preview limit. Open it in your editor.'
    const buffer = bytes.subarray(0, bytesRead)
    if (buffer.includes(0)) return 'New binary file. No text preview.'
    if (!bytesRead) return 'New empty file.'
    const lines = redact(buffer.toString('utf8'))
      .replace(/\r?\n$/, '')
      .split(/\r?\n/)
    return [
      '--- /dev/null',
      '+++ b/' + path,
      '@@ -0,0 +1,' + lines.length + ' @@',
      ...lines.map((line) => '+' + line),
    ].join('\n')
  } finally {
    await file.close()
  }
}

export async function diff(cwd: string, path: string, base?: string, old?: string): Promise<string> {
  const full = projectPath(cwd, path)
  const local = inside(cwd, full).split(sep).join('/')
  if (
    [local, old || ''].some((p) =>
      /(?:^|\/)(?:\.claude|\.ssh|\.aws|\.git|\.mcp\.json|\.env(?:\..*)?|\.npmrc|\.netrc|\.git-credentials|\.?credentials(?:\..*)?|.*\.(?:pfx|p12|pem|key))(?:$|\/)/i.test(
        p,
      ),
    ) ||
    /^(?:\.env(?:\..+)?|\.npmrc|\.netrc|\.git-credentials|\.?credentials(?:\.json)?|id_(?:rsa|ed25519)|.*\.(?:pfx|p12|pem|key))$/i.test(
      basename(local),
    )
  )
    return 'This file may contain credentials. Open it in your editor to review.'
  try {
    if (base) {
      if (!/^[a-f0-9]{40,64}$/.test(base)) throw Error()
      if (old) projectPath(cwd, old)
      const patch = await runGit(
        cwd,
        'diff',
        '--relative',
        '--no-color',
        '--no-ext-diff',
        '--no-textconv',
        '-M',
        base,
        'HEAD',
        '--',
        local,
        ...(old ? [old] : []),
      )
      return patch.length > 524288 ? 'Large diff. Review in Git.' : redact(patch)
    }
    if (old) {
      projectPath(cwd, old)
      const combined = await runGit(
        cwd,
        'diff',
        '--relative',
        '--no-color',
        '--no-ext-diff',
        '--no-textconv',
        '-M',
        'HEAD',
        '--',
        old,
        local,
      )
      return combined.length > 524288 ? 'Large diff. Review in Git.' : redact(combined)
    }
    const change = await runGit(cwd, ...status, '--', local)
    if (!change) return 'No pending change for this file. Refresh Git status.'
    if (change.startsWith('?? ')) return await previewNewFile(cwd, local)
    // Deleted files can be diffed without resolving an existing path.
    const flags = [
      'diff',
      '--relative',
      '--no-color',
      '--no-renames',
      '--no-ext-diff',
      '--no-textconv',
      '--ignore-submodules=all',
    ]
    const [staged, worktree] = await Promise.all([
      runGit(cwd, ...flags, '--cached', '--', local),
      runGit(cwd, ...flags, '--', local),
    ])
    const sections = [staged && 'Staged\n' + staged, worktree && 'Working tree\n' + worktree]
      .filter(Boolean)
      .join('\n')
    if (sections.length > 512 * 1024) return 'Large diff. Review this change in your editor.'
    return redact(sections) || 'No text changes to show.'
  } catch {
    throw new Error('Unable to show this diff. Check the file or inspect large changes with Git.')
  }
}
