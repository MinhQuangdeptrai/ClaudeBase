import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { safe } from './redact'
export type Scope = 'global' | 'project' | 'conversation'
export type Note = {
  id: string
  scope: Scope
  owner: string
  source: string
  created: number
  updated: number
  body: string
  origin: string
  revision: number
  pinned: number
  excluded: number
}
export type Options = { budget: number; capture: boolean; share: boolean }
export type MemoryCommand =
  | { action: 'list'; query?: string }
  | {
      action: 'save'
      scope: Scope
      body: string
      id?: string
      revision?: number
      pinned: boolean
      excluded: boolean
    }
  | { action: 'delete'; id: string; revision: number }
  | { action: 'options'; options: Options }
export class Memory {
  constructor(public db: DatabaseSync) {
    db.exec(`BEGIN;
CREATE TABLE IF NOT EXISTS options(cwd TEXT PRIMARY KEY,budget INTEGER,capture INTEGER,share INTEGER);
CREATE TABLE IF NOT EXISTS memory(id TEXT UNIQUE,scope TEXT,owner TEXT,source TEXT,created INTEGER,updated INTEGER,body TEXT,origin TEXT,revision INTEGER,pinned INTEGER,excluded INTEGER,UNIQUE(scope,owner,body));
CREATE INDEX IF NOT EXISTS scoped ON memory(scope,owner,updated);
CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(body,content='memory',content_rowid='rowid');
CREATE TRIGGER IF NOT EXISTS note_add AFTER INSERT ON memory BEGIN INSERT INTO search(rowid,body) VALUES(new.rowid,new.body); END;
CREATE TRIGGER IF NOT EXISTS note_remove AFTER DELETE ON memory BEGIN INSERT INTO search(search,rowid,body) VALUES('delete',old.rowid,old.body); END;
CREATE TRIGGER IF NOT EXISTS note_update AFTER UPDATE ON memory BEGIN INSERT INTO search(search,rowid,body) VALUES('delete',old.rowid,old.body); INSERT INTO search(rowid,body) VALUES(new.rowid,new.body); END; COMMIT;`)
  }
  options(cwd: string): Options {
    const row = this.db.prepare('select * from options where cwd=?').get(cwd)
    return { budget: Number(row?.budget || 8000), capture: !!row?.capture, share: !!row?.share }
  }
  retrieve(cwd: string, uid: string, query: string, injection = true) {
    const words = [...new Set(query.match(/[\p{L}\p{N}_-]+/gu) || [])]
      .filter((x) => x.length > 1)
      .slice(0, 24)
      .map((x) => x.slice(0, 80))
    const terms = words.map((x) => '"' + x + '"*').join(' OR ')
    return this.db
      .prepare(
        `select m.* from memory m left join (select rowid,rank from search where search match ?) hits on hits.rowid=m.rowid
where ((scope='global' and owner='') or (scope='project' and owner=?) or (scope='conversation' and owner=?))
and ${injection ? 'excluded=0 and (pinned=1 or hits.rowid is not null)' : terms ? 'hits.rowid is not null' : '1'}
order by pinned desc,coalesce(rank,0),updated desc limit ${injection ? 12 : 250}`,
      )
      .all(terms || '"none"', cwd, uid) as unknown as Note[]
  }
  capture(cwd: string, uid: string, body: string) {
    if (this.options(cwd).capture && body.trim())
      this.insert(uid, 'conversation', uid, body.slice(0, 1600), 'User objective', false, false)
  }
  insert(
    uid: string,
    scope: Scope,
    owner: string,
    body: string,
    origin: string,
    pin: boolean,
    exclude: boolean,
  ) {
    this.db
      .prepare('insert or ignore into memory values(?,?,?,?,?,?,?,?,1,?,?)')
      .run(randomUUID(), scope, owner, uid, Date.now(), Date.now(), safe(body.trim()), origin, +pin, +exclude)
  }
  handle(cwd: string, uid: string, c: MemoryCommand) {
    if (c.action === 'options') {
      const { budget, capture, share } = c.options
      if (
        !Number.isInteger(budget) ||
        budget < 1000 ||
        budget > 48000 ||
        typeof capture !== 'boolean' ||
        typeof share !== 'boolean'
      )
        throw Error('Choose 1000–48000 characters.')
      this.db.prepare('insert or replace into options values(?,?,?,?)').run(cwd, budget, +capture, +share)
    } else if (c.action === 'save' || c.action === 'delete') {
      const old = c.id
        ? this.db
            .prepare(
              "select * from memory where id=? and ((scope='global' and owner='') or (scope='project' and owner=?) or (scope='conversation' and owner=?))",
            )
            .get(c.id, cwd, uid)
        : undefined
      if ((c.id || c.action === 'delete') && (!old || old.revision !== c.revision))
        throw Error('Record changed. Refresh before editing.')
      if (c.action === 'delete') this.db.prepare('delete from memory where id=?').run(c.id)
      else {
        if (
          !['global', 'project', 'conversation'].includes(c.scope) ||
          typeof c.body !== 'string' ||
          !c.body.trim() ||
          c.body.length > 16000 ||
          typeof c.pinned !== 'boolean' ||
          typeof c.excluded !== 'boolean'
        )
          throw Error('Enter 1–16000 characters.')
        const owner = c.scope === 'global' ? '' : c.scope === 'project' ? cwd : uid
        if (old) {
          if (old.scope !== c.scope) throw Error('Scope cannot change.')
          this.db
            .prepare(
              "update memory set body=?,revision=revision+1,origin='Edited locally',updated=?,pinned=?,excluded=? where id=?",
            )
            .run(safe(c.body.trim()), Date.now(), +c.pinned, +c.excluded, c.id!)
        } else this.insert(uid, c.scope, owner, c.body, 'Manual', c.pinned, c.excluded)
      }
    } else if (c.action !== 'list') throw Error('Invalid memory operation.')
    return {
      options: this.options(cwd),
      notes: this.retrieve(cwd, uid, c.action === 'list' ? c.query?.slice(0, 500) || '' : '', false),
    }
  }
}
