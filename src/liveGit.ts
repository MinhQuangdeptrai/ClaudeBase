import { useState, useEffect } from 'react'
import type { Git } from './shared'
export const covers = (path: string, root: string) => path === root || path.startsWith(root + '/')
// One in-flight read per workspace. Merge any subsequent filesystem bursts
// before requesting another snapshot, including both sides of known renames.
export function useWorkspaceGit(cwd: string, rev: number, watching: boolean) {
  useEffect(() => {
    if (!watching || !cwd) return
    void window.base.watchFiles(cwd)
    return () => {
      void window.base.watchFiles(null)
    }
  }, [watching, cwd])
  const [git, setGit] = useState<Git>()
  useEffect(() => {
    setGit(undefined)
  }, [cwd])
  useEffect(() => {
    if (!cwd) return
    let current: Git | undefined,
      closed = false,
      busy = false,
      full = true
    const pending = new Set<string>()
    async function drain() {
      if (busy || closed) return
      busy = true
      try {
        while (!closed && (full || pending.size)) {
          const changed = [...pending]
          pending.clear()
          const affected = (name: string) => changed.some((p) => covers(name, p))
          const targets = new Set(changed)
          if (!full && changed.length <= 96)
            for (const change of current?.changes || []) {
              if (change.old && (affected(change.old) || affected(change.path))) {
                targets.add(change.old)
                targets.add(change.path)
              }
            }
          const paths =
            full || !current?.branch || targets.size > 96 || [...targets].join(' ').length > 16000
              ? undefined
              : [...targets]
          full = false
          const diff = await window.base.git(cwd, false, paths)
          if (closed) return
          if (paths && current) {
            if (diff.branch !== current.branch || !diff.branch) {
              full = true
              continue
            }
            diff.changes = [
              ...current.changes.filter(
                (c) => !targets.has(c.path) && !affected(c.path) && !(c.old && affected(c.old)),
              ),
              ...diff.changes,
            ].sort((a, b) => a.path.localeCompare(b.path))
          }
          current = diff
          setGit(diff)
        }
      } finally {
        busy = false
      }
    }
    const off = watching
      ? window.base.onFiles((e) => {
          if (e.cwd !== cwd || closed || e.failed) return
          if (e.index || e.reset) full = true
          else if (current?.branch || !current || !current.note?.includes('not a Git repository'))
            for (const path of e.paths) pending.add(path)
          if (pending.size > 96) {
            pending.clear()
            full = true
          }
          void drain()
        })
      : undefined
    const timer = setTimeout(() => void drain(), watching ? 0 : 350)
    return () => {
      clearTimeout(timer)
      closed = true
      off?.()
    }
  }, [cwd, rev, watching])
  return git
}
