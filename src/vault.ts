import { createHash, randomUUID } from 'node:crypto'
import { join, resolve } from 'node:path'
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
  watch,
  type FSWatcher,
} from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import type { Scope, Note } from './memory'
import { safe } from './redact'
export type VaultCommand =
  | { action: 'choose' | 'dedicated' | 'sync' | 'status' | 'disable' }
  | { action: 'set'; scopes: Scope[]; auto: boolean }
  | { action: 'resolve'; id: string; revision: number; choice: 'local' | 'markdown' }

type Config = { cwd: string; folder: string; scopes: string; auto: number; report: string }
function header(note: Note, revision: number) {
  return [
    '---',
    'id: ' + note.id,
    'scope: ' + note.scope,
    'source: ' + note.source,
    'revision: ' + revision,
    '---',
    '',
  ].join('\n')
}
function parseNote(raw: string, note: Note, baseline: number) {
  const prefix = header(note, baseline)
  const normalized = raw.replaceAll('\r\n', '\n')
  if (!normalized.startsWith(prefix)) throw Error('Frontmatter changed')
  const body = normalized.slice(prefix.length).trim()
  if (!body || body.length > 16000 || safe(body) !== body || body.includes('\0'))
    throw Error('Check note content or credentials')
  return body
}
type Revision = { id: string; folder: string; scope: Scope; hash: string; revision: number; baseline: number }
const sections = { global: 'Global', project: 'Projects', conversation: 'Conversations' }
const hash = (v: string) => createHash('sha256').update(v).digest('hex')
function checkDirectory(path: string, create = false) {
  if (create && !lstatSync(path, { throwIfNoEntry: false })) mkdirSync(path)
  const st = lstatSync(path)
  if (!st.isDirectory() || st.isSymbolicLink() || realpathSync(path) !== resolve(path))
    throw Error('Missing or redirected directory')
}
function read(file: string) {
  const st = lstatSync(file, { throwIfNoEntry: false })
  if (!st) return
  if (st.isSymbolicLink() || !st.isFile() || st.nlink !== 1 || st.size > 80000 || realpathSync(file) !== file)
    throw Error('Unsafe file')
  return readFileSync(file, 'utf8')
}
function replace(file: string, prior: string | undefined, next?: string) {
  // A concurrent author always wins. Preserve both versions on races.
  const temp = file + '.' + randomUUID() + '.bak'
  if (prior !== undefined) {
    renameSync(file, temp)
    if (read(temp) !== prior) throw Error('External edit saved as .bak')
  }
  if (next !== undefined) writeFileSync(file, next, { flag: 'wx', mode: 0o600 })
  if (prior !== undefined) unlinkSync(temp)
}
export class Vault {
  private watchers = new Map<
    string,
    { directories: string[]; handles: FSWatcher[]; timer?: ReturnType<typeof setTimeout> }
  >()
  closeWatchers(cwd?: string) {
    for (const [project, state] of this.watchers) {
      if (cwd && project !== cwd) continue
      this.watchers.delete(project)
      clearTimeout(state.timer)
      for (const handle of state.handles) handle.close()
    }
  }
  watchAll() {
    for (const row of this.db.prepare('select cwd from vault where auto=1').all())
      this.watchChanges(String(row.cwd))
  }
  watchChanges(cwd: string) {
    const settings = this.get(cwd)
    const directories: string[] = []
    if (settings?.auto) {
      for (const path of [
        settings.folder,
        ...Object.values(sections).map((name) => join(settings.folder, name)),
      ]) {
        try {
          checkDirectory(path)
          directories.push(path)
        } catch {}
      }
    }
    const previous = this.watchers.get(cwd)
    if (previous && directories.join('\0') === previous.directories.join('\0')) return
    this.closeWatchers(cwd)
    if (!directories.length) return
    const state: { directories: string[]; handles: FSWatcher[]; timer?: ReturnType<typeof setTimeout> } = {
      directories,
      handles: [],
    }
    this.watchers.set(cwd, state)
    const listener = (_event: string, name: string | null) => {
      if (
        name &&
        (!name.endsWith('.md') || name.endsWith('.conflict.md')) &&
        !Object.values(sections).some((section) => section === name)
      )
        return
      clearTimeout(state.timer)
      state.timer = setTimeout(() => {
        if (this.get(cwd)?.auto) {
          this.sync(cwd, true)
          this.watchChanges(cwd)
        }
      }, 600)
      state.timer.unref()
    }
    try {
      for (const path of directories) {
        const handle = watch(path, { persistent: false }, listener)
        handle.on('error', () => this.closeWatchers(cwd))
        state.handles.push(handle)
      }
    } catch {
      this.closeWatchers(cwd)
    }
  }
  resolve(cwd: string, uid: string, cmd: Extract<VaultCommand, { action: 'resolve' }>) {
    const config = this.get(cwd)
    if (!config || !['local', 'markdown'].includes(cmd.choice)) throw Error('Invalid conflict resolution.')
    const note = this.db
      .prepare(
        "select * from memory where id=? and ((scope='global' and owner='') or (scope='project' and owner=?) or (scope='conversation' and owner=?))",
      )
      .get(cmd.id, cwd, uid) as Note | undefined
    if (!note || note.revision !== cmd.revision || !config.scopes.split(',').includes(note.scope))
      throw Error('Refresh the note before resolving.')
    const old = this.db
      .prepare('select * from exported where folder=? and id=?')
      .get(config.folder, note.id) as Revision | undefined
    const file = this.path(config.folder, note, false)
    const raw = read(file)
    if (!raw || !old || hash(raw) === old.hash || note.revision === old.revision)
      throw Error('No tracked conflict.')
    const body = parseNote(raw, note, old.baseline)
    if (cmd.choice === 'markdown') {
      this.db.exec('BEGIN IMMEDIATE')
      try {
        this.db
          .prepare("update memory set body=?,updated=?,revision=revision+1,origin='Markdown' where id=?")
          .run(body, Date.now(), note.id)
        this.db
          .prepare('update exported set hash=?,revision=? where folder=? and id=?')
          .run(hash(raw), note.revision + 1, config.folder, note.id)
        this.db.exec('COMMIT')
      } catch (e) {
        this.db.exec('ROLLBACK')
        throw e
      }
    } else {
      writeFileSync(file + '.' + randomUUID() + '.conflict.md', raw, { flag: 'wx' })
      const next = header(note, note.revision) + safe(note.body) + '\n'
      replace(file, raw, next)
      this.db
        .prepare('update exported set hash=?,revision=?,baseline=? where folder=? and id=?')
        .run(hash(next), note.revision, note.revision, config.folder, note.id)
    }
    this.sync(cwd)
  }
  constructor(private db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS vault(cwd TEXT PRIMARY KEY,folder TEXT,scopes TEXT,auto INTEGER,report TEXT);
 CREATE TABLE IF NOT EXISTS exported(folder TEXT,id TEXT,scope TEXT,hash TEXT,revision INTEGER,baseline INTEGER,PRIMARY KEY(folder,id));`)
  }
  get(cwd: string) {
    return this.db.prepare('select * from vault where cwd=?').get(cwd) as Config | undefined
  }
  choose(cwd: string, root: string) {
    const base = realpathSync(root)
    checkDirectory(base)
    const folder = join(base, 'ClaudeBase')
    checkDirectory(folder, true)
    this.db
      .prepare("insert or replace into vault values(?,?,'project',0,'Select scopes and sync')")
      .run(cwd, folder)
  }
  set(cwd: string, scopes: Scope[], auto: boolean) {
    if (
      typeof auto !== 'boolean' ||
      !Array.isArray(scopes) ||
      scopes.length > 3 ||
      !scopes.every((s) => Object.hasOwn(sections, s))
    )
      throw Error('Invalid export settings.')
    this.db.prepare('update vault set scopes=?,auto=? where cwd=?').run(scopes.join(','), +auto, cwd)
  }
  automatic() {
    for (const { cwd } of this.db.prepare('select cwd from vault where auto=1').all()) {
      this.sync(String(cwd), true)
    }
  }
  removeDeleted() {
    for (const row of this.db
      .prepare('select distinct folder from exported where id not in (select id from memory)')
      .all()) {
      try {
        this.cleanup(String(row.folder))
      } catch {
        this.db
          .prepare("update vault set report='Check vault for pending deletions' where folder=?")
          .run(row.folder)
      }
    }
  }
  private path(folder: string, n: Revision | Note, create: boolean) {
    if (!/^[0-9a-f-]{36}$/.test(n.id) || !Object.hasOwn(sections, n.scope))
      throw Error('Invalid note identity')
    checkDirectory(folder)
    const dir = join(folder, sections[n.scope])
    checkDirectory(dir, create)
    return join(dir, n.id + '.md')
  }
  private cleanup(folder: string) {
    const removed = this.db
      .prepare('select * from exported where folder=? and id not in (select id from memory)')
      .all(folder) as unknown as Revision[]
    for (const old of removed) {
      const file = this.path(folder, old, false)
      const raw = read(file)
      if (raw !== undefined) {
        if (hash(raw) !== old.hash) throw Error('Deleted record has external edits')
        replace(file, raw)
      }
      this.db.prepare('delete from exported where folder=? and id=?').run(folder, old.id)
    }
  }
  sync(cwd: string, automatic = false) {
    const config = this.get(cwd)
    if (!config) return
    const { folder } = config
    const issues: string[] = []
    let writes = 0,
      imports = 0
    try {
      checkDirectory(folder)
      this.cleanup(folder)
      const notes = this.db
        .prepare(
          "select * from memory where (scope='global' and owner='') or (scope='project' and owner=?) or (scope='conversation' and owner in (select uid from conversations where cwd=?))",
        )
        .all(cwd, cwd) as unknown as Note[]
      for (const n of notes) {
        if (!config.scopes.split(',').includes(n.scope)) continue
        try {
          const old = this.db.prepare('select * from exported where folder=? and id=?').get(folder, n.id) as
            Revision | undefined
          const file = this.path(folder, n, !old)
          const raw = read(file)
          if (!old && raw !== undefined) throw Error('Existing note')
          if (old) {
            if (raw === undefined) throw Error('Moved or missing note')
            if (hash(raw) !== old.hash) {
              if (n.revision !== old.revision) throw Error('Conflict')
              const body = parseNote(raw, n, old.baseline)
              this.db
                .prepare(
                  "update memory set body=?,updated=?,revision=revision+1,origin='Markdown' where id=? and revision=?",
                )
                .run(body, Date.now(), n.id, n.revision)
              this.db
                .prepare('update exported set hash=?,revision=? where folder=? and id=?')
                .run(hash(raw), n.revision + 1, folder, n.id)
              imports++
              // Keep author formatting intact. The frontmatter revision remains the export baseline.
              continue
            }
            if (n.revision === old.revision) continue
          }
          const next = header(n, n.revision) + safe(n.body) + '\n'
          replace(file, raw, next)
          this.db
            .prepare('insert or replace into exported values(?,?,?,?,?,?)')
            .run(folder, n.id, n.scope, hash(next), n.revision, n.revision)
          writes++
        } catch (err) {
          issues.push(
            n.id.slice(0, 8) +
              ' · ' +
              (err instanceof Error && !/SQL|constraint|[\\/]/i.test(err.message)
                ? err.message
                : 'Check note path or duplicate'),
          )
        }
      }
    } catch {
      issues.push('Vault unavailable or changed. Check the folder and pending deletions.')
    }
    if (automatic && !writes && !imports && !issues.length) return
    this.db
      .prepare('update vault set report=? where cwd=?')
      .run([writes + ' exported · ' + imports + ' imported', ...issues.slice(0, 6)].join('\n'), cwd)
  }
}
