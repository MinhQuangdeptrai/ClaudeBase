import { DatabaseSync, backup } from 'node:sqlite'
import { mkdirSync, existsSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
export const schemaVersion = 2
function verified(db: DatabaseSync) {
  if (db.prepare('pragma quick_check').get()?.quick_check !== 'ok')
    throw Error('SQLite integrity check failed.')
  if (db.prepare('pragma foreign_key_check').get()) throw Error('SQLite relationship check failed.')
  return Number(db.prepare('pragma user_version').get()?.user_version)
}
export async function snapshot(source: string, destination: string) {
  const database = new DatabaseSync(source, { readOnly: true })
  try {
    const version = verified(database)
    if (version > schemaVersion) throw Error('Database created by a newer version.')
    await backup(database, destination)
  } finally {
    database.close()
  }
  const copy = new DatabaseSync(destination, { readOnly: true })
  try {
    const version = verified(copy)
    if (!copy.prepare("select name from sqlite_schema where type='table' and name='conversations'").get())
      throw Error('This file is not a ClaudeBase workspace backup.')
    return version
  } finally {
    copy.close()
  }
}
export async function beforeOpen(path: string) {
  if (!existsSync(path)) {
    if (existsSync(path + '-wal') || existsSync(path + '-shm'))
      throw Error('Database missing while SQLite sidecars exist.')
    return
  }
  const db = new DatabaseSync(path, { readOnly: true })
  let version: number
  try {
    version = verified(db)
  } finally {
    db.close()
  }
  if (version > schemaVersion) throw Error('Database created by a newer version.')
  if (version < schemaVersion) {
    const dir = join(dirname(path), 'backups')
    mkdirSync(dir, { recursive: true })
    await snapshot(path, join(dir, 'workspace-v' + version + '-' + randomUUID() + '.sqlite'))
  }
}
export async function restore(source: string, database: string) {
  const token = randomUUID()
  const staged = database + '.restore-' + token
  await snapshot(source, staged)
  const moved: string[] = []
  try {
    for (const file of [database, database + '-wal', database + '-shm']) {
      if (!existsSync(file)) continue
      renameSync(file, file + '.previous-' + token)
      moved.push(file)
    }
    renameSync(staged, database)
  } catch (error) {
    for (const file of moved.reverse()) renameSync(file + '.previous-' + token, file)
    throw error
  }
}
