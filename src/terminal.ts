import { fork, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { release } from 'node:os'
import { join, isAbsolute, basename } from 'node:path'
import type { IPty } from 'node-pty'
import { agyEnv, claudeEnv } from './agy'

export type TerminalEvent = { id: string; data?: string; exit?: number }
type Launch = {
  type: 'launch'
  cwd: string
  cols: number
  rows: number
  native: string
  args?: string[]
  cliPath?: string
  packaged: boolean
}
type Request = Launch | { type: 'input'; data: string } | { type: 'resize'; cols: number; rows: number }
type Response = { data: string } | { exit: number }

function dimensions(cols: number, rows: number) {
  if (
    !Number.isSafeInteger(cols) ||
    cols < 2 ||
    cols > 500 ||
    !Number.isSafeInteger(rows) ||
    rows < 1 ||
    rows > 300
  )
    throw Error('Invalid terminal size.')
}
function shell() {
  const pwsh = join(process.env.ProgramFiles!, 'PowerShell', '7', 'pwsh.exe')
  return existsSync(pwsh)
    ? pwsh
    : join(process.env.SystemRoot!, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
}

// node-pty's ConPTY output worker can outlive a natural shell exit. Isolate its
// native handles in a short-lived process. The Job supervisor monitors this
// process, which exits on IPC disconnect or explicit close.
function host() {
  let pty: IPty | undefined
  let ended = false
  let pending = ''
  let timer: NodeJS.Timeout | undefined
  const send = (event: Response, done?: () => void) =>
    process.send?.(event, (err: Error | null) => {
      if (err) process.exit(1)
      done?.()
    })
  const flush = () => {
    clearTimeout(timer)
    timer = undefined
    if (!pending) return
    const data = pending
    pending = ''
    send({ data }, () => {
      if (!ended) pty?.resume()
    })
  }
  const finish = (exit: number) => {
    if (ended) return
    ended = true
    flush()
    send({ exit }, () => process.exit(0))
  }
  process.once('disconnect', () => process.exit(0))
  process.on('message', (request: Request) => {
    if (ended) return
    try {
      if (request.type === 'launch' && !pty) {
        const { native, cols, rows, cwd, cliPath, packaged } = request
        const lib: typeof import('node-pty') = createRequire(import.meta.url)(
          packaged ? join(native, 'node-pty') : 'node-pty',
        )
        const env = {
          ...(cliPath
            ? basename(cliPath).toLowerCase() === 'agy.exe'
              ? agyEnv()
              : claudeEnv()
            : process.env),
          TERM: 'xterm-256color',
          TERM_PROGRAM: 'ClaudeBase',
          COLORTERM: 'truecolor',
        }
        for (const key of Object.keys(env)) {
          if (
            /^(ELECTRON_RUN_AS_NODE|ELECTRON_NO_ASAR|NODE_CHANNEL_FD|NODE_CHANNEL_SERIALIZATION_MODE)$/i.test(
              key,
            )
          )
            delete env[key as keyof typeof env]
        }
        const command = cliPath ? [cliPath, ...(request.args || [])] : [shell(), '-NoLogo', '-NoProfile']
        pty = lib.spawn(join(native, 'supervisor.exe'), ['pty:' + process.pid, ...command], {
          cwd,
          env,
          cols,
          rows,
          useConpty: true,
        })
        pty.onData((data) => {
          if (ended) return
          pending += data
          if (pending.length >= 65536) pty?.pause()
          timer ??= setTimeout(flush, 10)
        })
        pty.onExit(({ exitCode }) => finish(exitCode ?? 1))
      } else if (request.type === 'input') pty?.write(request.data)
      else if (request.type === 'resize') {
        // A shell can exit between the renderer resize and the PTY callback.
        try {
          pty?.resize(request.cols, request.rows)
        } catch {}
      }
    } catch {
      pending +=
        '\r\nCould not start or reach the terminal. Check PowerShell, ConPTY and the installation.\r\n'
      finish(125)
    }
  })
}

if (
  process.send &&
  process.argv[1] === import.meta.filename &&
  /^terminal\.(?:mjs|ts)$/.test(basename(import.meta.filename))
)
  host()

export class TerminalService {
  private live = new Map<string, { child: ChildProcess; cwd: string; claude: boolean }>()
  private closing = false
  constructor(private readonly emit: (e: TerminalEvent) => void) {}

  start(cwd: string, cols: number, rows: number, cliPath?: string, args?: string[]) {
    if (this.closing) throw Error('ClaudeBase is closing.')
    dimensions(cols, rows)
    if (process.platform !== 'win32' || Number(release().split('.')[2]) < 18309)
      throw Error('The terminal requires Windows 10 version 1903 or later.')
    if (!isAbsolute(cwd) || !statSync(cwd).isDirectory()) throw Error('Select a project folder.')
    if (
      cliPath !== undefined &&
      (!isAbsolute(cliPath) ||
        !['claude.exe', 'agy.exe'].includes(basename(cliPath).toLowerCase()) ||
        !statSync(cliPath).isFile())
    )
      throw Error('Claude Code is unavailable.')
    if ([...this.live.values()].some((t) => t.cwd === cwd && t.claude === !!cliPath))
      throw Error('This terminal is already open for the project.')
    const id = randomUUID()
    const source = import.meta.filename.endsWith('.ts')
    const packaged = import.meta.dirname.includes('app.asar')
    const native = join(
      packaged
        ? (process as NodeJS.Process & { resourcesPath: string }).resourcesPath
        : join(import.meta.dirname, '..'),
      'native',
    )
    if (!existsSync(join(native, 'supervisor.exe')))
      throw Error('Missing terminal supervisor. Repair the installation.')
    const child = fork(join(import.meta.dirname, source ? 'terminal.ts' : 'terminal.mjs'), [], {
      execArgv: source ? ['--import', 'tsx'] : [],
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    this.live.set(id, { child, cwd, claude: !!cliPath })
    const finish = (exit: number) => {
      if (!this.live.delete(id)) return
      this.emit({ id, exit })
    }
    child.on('error', () => {
      child.kill()
      finish(125)
    })
    child.once('exit', (code) => finish(code || 125))
    child.on('message', (message: Response) => {
      if ('exit' in message) finish(message.exit)
      else if (this.live.has(id)) this.emit({ id, data: message.data })
    })
    child.send({ type: 'launch', cwd, cols, rows, native, cliPath, args, packaged } satisfies Launch)
    return id
  }
  input(id: string, data: string) {
    if (typeof data !== 'string' || !data.length || data.length > 128 * 1024)
      throw Error('Invalid terminal input.')
    this.live.get(id)?.child.send({ type: 'input', data } satisfies Request)
  }
  resize(id: string, cols: number, rows: number) {
    dimensions(cols, rows)
    this.live.get(id)?.child.send({ type: 'resize', cols, rows } satisfies Request)
  }
  close(id: string) {
    const entry = this.live.get(id)
    if (!entry) return
    this.live.delete(id)
    entry.child.kill()
  }
  get size() {
    return this.live.size
  }
  shutdown() {
    this.closing = true
    for (const id of this.live.keys()) this.close(id)
  }
}
