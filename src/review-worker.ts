import { parentPort, workerData } from 'node:worker_threads'
import { lstat, readFile } from 'node:fs/promises'
import { isUtf8 } from 'node:buffer'
import { join } from 'node:path'
import { structuredPatch, formatPatch } from 'diff'
import { git, gitBlob, runGit, resolveFile } from './workspace.js'
import type { Git, Change } from './shared.js'
import { redact } from './redact.js'

const flags = ['diff', '--relative', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all']
const sensitive =
  /(?:^|\/)(?:\.env(?:\..*)?|\.git|\.ssh|\.aws|\.claude|\.mcp\.json|\.npmrc|\.netrc|\.git-credentials|\.?credentials(?:\..*)?|id_(?:rsa|ed25519)|.*\.(?:pfx|p12|pem|key))(?:$|\/)/i
async function head(cwd: string) {
  return (await runGit(cwd, 'rev-parse', '--verify', 'HEAD').catch(() => '')).trim()
}
function stats(data: string) {
  const fields = data.split('\0')
  const counts = new Map<string, Partial<Change>>()
  for (let i = 0; i < fields.length && fields[i]; i++) {
    const [, a, d, file] = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(fields[i])!
    const old = file ? undefined : fields[++i],
      path = file || fields[++i]
    counts.set(path, { old, ...(a === '-' ? { binary: true } : { plus: +a, minus: +d }) })
  }
  return counts
}
async function read(cwd: string, path: string) {
  if (sensitive.test(path)) return
  try {
    const info = await lstat(join(cwd, path))
    if (info.size > 1024 * 1024 || info.nlink > 1 || !info.isFile()) return
    return await readFile(await resolveFile(cwd, path))
  } catch (err: any) {
    if (err.code === 'ENOENT') return null
  }
}
function lines(bytes: Buffer) {
  if (bytes.includes(0) || !isUtf8(bytes)) return
  return bytes.toString().replaceAll('\r\n', '\n')
}
export async function overview(cwd: string, paths = ['.']) {
  const g = await git(cwd, paths)
  if (!g.changes.length) return g
  try {
    const commit = await head(cwd)
    const values = stats(
      await runGit(cwd, ...flags, '-M', '--numstat', '-z', commit || '--cached', '--', ...paths),
    )
    for (const [path, stat] of values) {
      if (
        stat.old &&
        g.changes.some((c) => c.path === path) &&
        g.changes.some((c) => c.path === stat.old && c.status === 'D')
      ) {
        g.changes = g.changes.filter((c) => c.path !== stat.old)
        g.changes.find((c) => c.path === path)!.status = 'R'
      }
    }
    let count = 0
    for (const change of g.changes) {
      if (change.status === '??' || !commit) {
        if (++count > 128) continue
        const bytes = await read(cwd, change.path)
        if (!bytes) continue
        const text = lines(bytes)
        if (text === undefined) change.binary = true
        else {
          change.plus = text ? text.split('\n').length - Number(text.endsWith('\n')) : 0
          change.minus = 0
        }
      } else Object.assign(change, values.get(change.path) ?? {})
    }
  } catch {
    g.note = 'Some line counts unavailable.'
  }
  return g
}
export async function branch(cwd: string): Promise<Git> {
  const refs = (
    await runGit(cwd, 'for-each-ref', '--format=%(refname) %(symref) %(HEAD)', 'refs/heads', 'refs/remotes')
  )
    .split('\n')
    .map((line) => line.split(' '))
  const current = refs.find((r) => r[2] === '*')?.[0]
  const main =
    refs.find((r) => r[0] === 'refs/remotes/origin/HEAD')?.[1] ||
    refs.find((r) => r[1] && r[0].endsWith('/HEAD'))?.[1] ||
    ['main', 'master', 'trunk'].map((b) => 'refs/heads/' + b).find((b) => refs.some((r) => r[0] === b))
  if (!main || main === current || !current)
    return { branch: '', changes: [], note: 'No separate comparison branch identified.' }
  const base = (await runGit(cwd, 'merge-base', main, 'HEAD')).trim()
  const args = [...flags, '-M', '-z']
  const [names, counts] = await Promise.all(
    ['--name-status', '--numstat'].map((key) => runGit(cwd, ...args, key, base, 'HEAD', '--', '.')),
  )
  const values = stats(counts),
    fields = names.split('\0'),
    changes: Change[] = []
  for (let i = 0; fields[i];) {
    const status = fields[i++]
    if (status.startsWith('R')) i++
    const path = fields[i++]
    changes.push({ status, path, ...values.get(path) })
  }
  return {
    branch: current.slice(11),
    base,
    changes,
    note: 'From ' + main.replace(/^refs\/(heads|remotes)\//, '') + ' · ' + base.slice(0, 8) + ' to HEAD',
  }
}
export async function snapshot(cwd: string) {
  const [g, commit] = await Promise.all([git(cwd), head(cwd)])
  if (g.note || g.changes.length > 256) throw Error()
  const files = new Map<string, Buffer | null | undefined>()
  let size = 0
  for (const { path } of g.changes) {
    const data = await read(cwd, path)
    size += data?.length || 0
    if (size > 12 * 1024 * 1024) throw Error()
    files.set(path, data)
  }
  return { files, commit }
}
async function original(cwd: string, commit: string, path: string) {
  if (sensitive.test(path)) return
  if (!commit) return null
  try {
    const info = await runGit(cwd, 'ls-tree', '-z', commit, '--', path)
    if (!info) return null
    if (!/^100\d+ blob /.test(info)) return
    const bytes = await gitBlob(cwd, commit + ':./' + path)
    if (bytes.length <= 1024 * 1024) return bytes
  } catch {
    return
  }
}
export async function compare(cwd: string, before: Awaited<ReturnType<typeof snapshot>>): Promise<Git> {
  const after = await snapshot(cwd)
  const names = new Set([...before.files.keys(), ...after.files.keys()])
  if (before.commit !== after.commit) {
    if (!before.commit || !after.commit) throw Error()
    for (const name of (
      await runGit(cwd, ...flags, '--no-renames', '--name-only', '-z', before.commit, after.commit, '--', '.')
    ).split('\0'))
      if (name) names.add(name)
  }
  const changes: Change[] = []
  const removed = new Map<string, Buffer>(),
    added = new Map<string, Buffer>()
  let held = 0,
    skipped = 0,
    budget = 1024 * 1024
  for (const path of names) {
    if (names.size > 256 || budget < -12 * 1024 * 1024) throw Error()
    const a = before.files.has(path) ? before.files.get(path) : await original(cwd, before.commit, path)
    const b = after.files.has(path) ? after.files.get(path) : await read(cwd, path)
    held += (a?.length || 0) + (b?.length || 0)
    if (held > 24 * 1024 * 1024) throw Error()
    if (a === undefined || b === undefined) {
      skipped++
      continue
    }
    if (a === b || (a?.equals(b ?? Buffer.from([])) && b !== null)) continue
    const status = a === null ? 'A' : b === null ? 'D' : 'M'
    if (a && !b) removed.set(path, a)
    if (b && !a) added.set(path, b)
    const from = a === null ? '' : lines(a),
      to = b === null ? '' : lines(b)
    if (from === undefined || to === undefined) {
      changes.push({ path, status, binary: true, patch: 'Binary change.' })
      continue
    }
    if (from === to && status === 'M') continue
    const diff = structuredPatch('a/' + path, 'b/' + path, from, to, undefined, undefined, { timeout: 150 })
    if (!diff) {
      skipped++
      continue
    }
    let plus = 0,
      minus = 0
    for (const h of diff.hunks)
      for (const line of h.lines) {
        if (line.startsWith('+')) plus++
        if (line.startsWith('-')) minus++
      }
    const raw = formatPatch(diff)
    budget -= raw.length
    changes.push({
      path,
      status,
      plus,
      minus,
      patch: budget >= 0 ? redact(raw) : 'Diff preview limit reached.',
    })
  }
  const paired = new Set<string>()
  for (const [path, bytes] of added) {
    const matches = [...removed].filter(([, prev]) => prev.equals(bytes))
    if (matches.length !== 1 || [...added.values()].filter((v) => v.equals(bytes)).length !== 1) continue
    const old = matches[0][0]
    paired.add(old)
    Object.assign(
      changes.find((c) => c.path === path)!,
      { old, status: 'R', plus: 0, minus: 0, patch: 'Identical content moved from ' + old + ' to ' + path },
    )
  }
  return {
    branch: '',
    changes: changes.filter((c) => !paired.has(c.path)),
    note: skipped ? skipped + ' private, large or unreadable paths omitted.' : undefined,
  }
}
if (parentPort && workerData?.review) {
  const { cwd, review } = workerData
  const unavailable = () =>
    parentPort!.postMessage({
      branch: '',
      changes: [],
      note: 'Comparison unavailable for this workspace or snapshot size.',
    })
  if (review === 'turn')
    snapshot(cwd)
      .then((before) => {
        parentPort!.once('message', () =>
          compare(cwd, before)
            .then((value) => parentPort!.postMessage(value))
            .catch(unavailable),
        )
        parentPort!.postMessage('ready')
      })
      .catch(unavailable)
  else
    (review === 'branch' ? branch(cwd) : overview(cwd, workerData.paths))
      .then((value) => parentPort!.postMessage(value))
      .catch(unavailable)
}
