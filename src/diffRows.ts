import { parsePatch } from 'diff'

export type DiffRow = { mark: string; old?: number; next?: number; text: string }
export function diffRows(patch: string): DiffRow[] {
  const rows: DiffRow[] = []
  try {
    for (const section of patch.replace(/\r\n/g, '\n').split(/^(?=Staged\n|Working tree\n)/m)) {
      const offset = section.search(/^@@ /m)
      if (offset < 0) continue
      const scope = section.match(/^(Staged|Working tree)\n/)?.[1]
      if (scope) rows.push({ mark: '', text: scope })
      for (const file of parsePatch(section.slice(offset))) {
        for (const h of file.hunks) {
          let old = h.oldStart,
            next = h.newStart
          if (rows.length && rows.at(-1)?.mark) rows.push({ mark: '', text: '···' })
          for (const line of h.lines) {
            const mark = line[0] || ' '
            if (mark === '\\') {
              rows.push({ mark: '', text: line })
              continue
            }
            rows.push({
              mark,
              text: line.slice(1),
              old: mark === '+' ? undefined : old++,
              next: mark === '-' ? undefined : next++,
            })
          }
        }
      }
    }
  } catch {
    return []
  }
  return rows
}
