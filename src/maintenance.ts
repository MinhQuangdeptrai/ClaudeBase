import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { homedir, release } from 'node:os'
import { join, delimiter, relative, isAbsolute } from 'node:path'
import { existsSync } from 'node:fs'
import { readFile, readdir, stat } from 'node:fs/promises'
import { redact } from './redact'
import { detect } from './engine'
const exec = promisify(execFile)
const home = homedir()
const dirs = [...new Set((process.env.PATH || '').split(delimiter).filter((d) => /^[a-z]:[\\/]/i.test(d)))]
function safePath(path: string) {
  return redact(path.replace(home, '%USERPROFILE%'))
}
export async function doctor(cwd: string) {
  const cli = await detect()
  const rows = [
    {
      name: 'Windows ' + release() + ' · ' + process.arch,
      path: cwd ? safePath(cwd) : 'No project',
      result: dirs.length + ' absolute local PATH entries inherited · UTF-8 pipes · ConPTY',
    },
    { name: 'Claude Code', path: safePath(cli.path), result: cli.version || cli.error || 'Unavailable' },
  ]
  const specs: [string, string, string[], string?][] = [
    ['Python', 'python.exe', ['--version']],
    ['Python Launcher', 'py.exe', ['--version']],
    ['uv', 'uv.exe', ['--version']],
    ['Node.js', 'node.exe', ['--version']],
    ['npm', 'npm.cmd', []],
    ['Git', 'git.exe', ['--version']],
    [
      'Git Bash',
      'bash.exe',
      ['--version'],
      process.env.CLAUDE_CODE_GIT_BASH_PATH || join(process.env.ProgramFiles!, 'Git', 'bin', 'bash.exe'),
    ],
    ['PowerShell', 'pwsh.exe', ['--version']],
    [
      'Windows PowerShell',
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.ToString()'],
    ],
    ['CMD', 'cmd.exe', ['/d', '/c', 'ver'], process.env.ComSpec],
    ['FFmpeg', 'ffmpeg.exe', ['-version']],
  ]
  const local = process.env.LOCALAPPDATA || ''
  const python = join(local, 'Python', 'bin', 'python.exe')
  // Windows execution aliases are reparse points. Node's stat/exists can miss
  // them even though CreateProcess and Git Bash both resolve them.
  const aliasDirs = new Map<string, string[]>()
  for (const dir of dirs)
    if (/\\Microsoft\\WindowsApps[\\/]?$/i.test(dir))
      aliasDirs.set(
        dir,
        (await readdir(dir).catch(() => [] as string[])).map((n) => n.toLowerCase()),
      )
  const probes = await Promise.all(
    specs.map(async ([name, file, args, override]) => {
      const path =
        override ||
        dirs
          .map((dir) =>
            aliasDirs.get(dir)?.includes(file) || existsSync(join(dir, file)) ? join(dir, file) : '',
          )
          .find(Boolean) ||
        ''
      const row = { name, path: safePath(path), result: '' }
      if (!path || !isAbsolute(path) || (!existsSync(path) && !/\\Microsoft\\WindowsApps\\/i.test(path)))
        return { ...row, result: 'Not found · verify installation and PATH, then restart.' }
      if (cwd && !relative(cwd, path).startsWith('..') && !isAbsolute(relative(cwd, path)))
        return { ...row, result: 'Workspace command shadows PATH · skipped for safety.' }
      const alias = /\\Microsoft\\WindowsApps\\/i.test(path)
      if (alias && !['python.exe', 'py.exe'].includes(file))
        return { ...row, result: 'WindowsApps alias · verify App Execution Aliases.' }
      if (file === 'npm.cmd') {
        try {
          const version = JSON.parse(
            await readFile(join(path, '..', 'node_modules', 'npm', 'package.json'), 'utf8'),
          ).version
          row.result = 'Manifest ' + (/^\d+\.\d+\.\d+$/.test(version) ? version : 'unknown')
        } catch {
          row.result = 'Shim found · verify npm --version in Terminal'
        }
        return row
      }
      try {
        const out = await exec(path, args, { windowsHide: true, timeout: 5500, cwd: home, maxBuffer: 65536 })
        row.result =
          (alias ? 'WindowsApps · ' : '') +
          ((out.stdout + out.stderr).match(/\d+(?:\.\d+){1,5}/)?.[0] || 'Exit 0')
      } catch (e: any) {
        row.result =
          'Exit ' +
          String(e.code ?? 'timeout') +
          (alias
            ? ' · WindowsApps alias. Check Settings → Apps → App execution aliases.'
            : ' · verify the executable in Terminal.')
      }
      return row
    }),
  )
  if (probes[0].result.includes('9009'))
    probes[0].result +=
      ' Git Bash reports exit 49.' + (probes[1].result.includes('3.') ? ' Try py --version.' : '')
  rows.push(...probes)
  if (existsSync(python) && probes[0].path !== safePath(python)) {
    const out = await exec(python, ['--version'], { windowsHide: true, timeout: 5000, cwd: home }).catch(
      () => null,
    )
    rows.push({
      name: 'Alternate Python',
      path: safePath(python),
      result:
        (out?.stdout.match(/\d+\.\d+\.\d+/)?.[0] || 'Unavailable') +
        ' · use an explicit interpreter or activate the project environment.',
    })
  }
  if (cwd)
    for (const [manifest, dep] of [
      ['package.json', 'node_modules'],
      ['pyproject.toml', '.venv'],
      ['requirements.txt', '.venv'],
      ['Cargo.toml', 'Cargo.lock'],
      ['go.mod', 'go.sum'],
    ])
      if (existsSync(join(cwd, manifest)))
        rows.push({
          name: manifest,
          path: dep,
          result: existsSync(join(cwd, dep))
            ? 'Present · versions not checked'
            : 'Missing · check project setup instructions.',
        })
  return rows
}
export async function liveSessions(config: string) {
  const dir = join(config, 'sessions')
  const ids: string[] = []
  for (const file of await readdir(dir).catch(() => [] as string[])) {
    if (!/^\d+\.json$/.test(file)) continue
    try {
      const s = JSON.parse(await readFile(join(dir, file), 'utf8'))
      if (Number.isInteger(s.pid) && s.pid > 0 && typeof s.sessionId === 'string') {
        process.kill(s.pid, 0)
        ids.push(s.sessionId)
      }
    } catch {}
  }
  return ids
}
export function newer(candidate: string, version: string) {
  if (![candidate, version].every((v) => /^\d+\.\d+\.\d+$/.test(v))) return false
  const delta = candidate.split('.').map((v, i) => Number(v) - Number(version.split('.')[i]))
  return (delta.find((x) => x !== 0) ?? 0) > 0
}
export async function installation(config: string) {
  const cli = await detect()
  let channel = 'latest'
  try {
    if (JSON.parse(await readFile(join(config, 'settings.json'), 'utf8')).autoUpdatesChannel === 'stable')
      channel = 'stable'
  } catch {}
  const native =
    !!cli.version &&
    !cli.error &&
    cli.path === join(home, '.local', 'bin', 'claude.exe') &&
    (await stat(join(home, '.local', 'share', 'claude', 'versions', cli.version)).catch(() => null))?.size ===
      (await stat(cli.path).catch(() => null))?.size
  return {
    ...cli,
    channel,
    native,
    method: native
      ? 'Native installer'
      : /winget/i.test(cli.path)
        ? 'WinGet'
        : 'Unverified · use original package manager',
  }
}
export async function latest(channel: string) {
  const r = await fetch('https://downloads.claude.ai/claude-code-releases/' + channel, {
    signal: AbortSignal.timeout(12000),
  })
  const v = (await r.text()).trim()
  if (!r.ok || !/^\d+\.\d+\.\d+$/.test(v)) throw Error('Release feed unavailable · HTTP ' + r.status)
  return v
}
export async function updateNative(config: string) {
  const d = await installation(config)
  if (!d.native) throw Error('Native installer could not be verified.')
  try {
    await exec(d.path, ['update'], { cwd: home, windowsHide: true, maxBuffer: 1024 * 1024 })
  } catch (e: any) {
    throw Error(
      'claude update · ' + e.code + ' · ' + safePath(String(e.stderr || e.stdout || e.message)).slice(-600),
    )
  }
  const after = await detect()
  if (after.error || after.path !== d.path) throw Error('Cannot verify the updated executable.')
  return 'Verified ' + d.version + ' → ' + after.version
}
