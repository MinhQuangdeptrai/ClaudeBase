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
} from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import type { Scope, Note } from './memory'
import { safe } from './redact'
export type VaultCommand =
  | { action: 'choose' | 'dedicated' | 'sync' | 'status' | 'disable' }
  | { action: 'set'; scopes: Scope[]; auto: boolean }
type Config = { cwd: string; folder: string; scopes: string; auto: number; report: string }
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
    for (const { cwd } of this.db.prepare('select cwd from vault where auto=1').all()) this.sync(String(cwd))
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
  sync(cwd: string) {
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
          const header = (rev: number) =>
            [
              '---',
              'id: ' + n.id,
              'scope: ' + n.scope,
              'source: ' + n.source,
              'revision: ' + rev,
              '---',
              '',
            ].join('\n')
          if (!old && raw !== undefined) throw Error('Existing note')
          if (old) {
            if (raw === undefined) throw Error('Moved or missing note')
            if (hash(raw) !== old.hash) {
              if (n.revision !== old.revision) throw Error('Conflict')
              const text = raw.replaceAll('\r\n', '\n')
              if (!text.startsWith(header(old.baseline))) throw Error('Frontmatter changed')
              const body = text.slice(header(old.baseline).length).trim()
              if (!body || body.length > 16000 || safe(body) !== body || body.includes('\0'))
                throw Error('Check note content or credentials')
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
          const next = header(n.revision) + safe(n.body) + '\n'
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
    this.db
      .prepare('update vault set report=? where cwd=?')
      .run([writes + ' exported · ' + imports + ' imported', ...issues.slice(0, 6)].join('\n'), cwd)
  }
}
