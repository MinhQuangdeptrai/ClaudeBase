import { useEffect, useState } from 'react'
import { ArrowUpRight, FileCode2, RefreshCw, ScanSearch } from 'lucide-react'
import type { Change, Git } from './shared'
export function Stats({ items }: { items: Change[] }) {
  let plus = 0,
    minus = 0,
    partial = false
  for (const item of items) {
    if (item.binary) continue
    if (item.plus == null || item.minus == null) partial = true
    else {
      plus += item.plus
      minus += item.minus
    }
  }
  if (!items.some((c) => c.plus != null && c.minus != null)) return null
  return (
    <span
      className="stats"
      title={partial ? 'Partial counts. Some files unavailable.' : 'Text lines added and deleted'}
    >
      <b className="green">+{plus}</b> <b className="red">−{minus}</b>
      {partial ? ' *' : ''}
    </span>
  )
}
export function Review({
  visible = true,
  git,
  cwd,
  turn,
  refresh,
  ask,
  rev,
  request,
}: {
  visible?: boolean
  git?: Git
  cwd: string
  turn?: Git
  refresh: () => void
  ask: () => void
  rev: number
  request?: number
}) {
  const [scope, select] = useState(request ? 'Last turn' : 'Uncommitted')
  const [file, setFile] = useState('')
  const [patch, setPatch] = useState('')
  const [branch, setBranch] = useState<Git>()
  useEffect(() => {
    if (request) {
      select('Last turn')
      setFile('')
    }
  }, [request])
  useEffect(() => {
    if (!visible || scope !== 'Branch') return
    let valid = true
    setBranch(undefined)
    window.base.git(cwd, true).then((g) => {
      if (valid) setBranch(g)
    })
    return () => {
      valid = false
    }
  }, [scope, cwd, rev, visible])
  const data = scope === 'Uncommitted' ? git : scope === 'Branch' ? branch : turn
  const item = data?.changes.find((row) => row.path === file)
  useEffect(() => {
    if (!item || !visible) return
    if (item.patch !== undefined) {
      setPatch(item.patch)
      return
    }
    let valid = true
    setPatch('Loading…')
    window.base
      .diff(cwd, item.path, data?.base, item.old)
      .then((s) => {
        if (valid) setPatch(s)
      })
      .catch(() => {
        if (valid) setPatch('Diff unavailable. Refresh to retry.')
      })
    return () => {
      valid = false
    }
  }, [item, cwd, visible])
  return (
    <section className="review">
      <header>
        <select
          aria-label="Review scope"
          value={scope}
          onChange={(e) => {
            select(e.target.value)
            setFile('')
          }}
        >
          {['Uncommitted', 'Branch', 'Last turn'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        {data && (data.changes.length > 0 || !data.note) && <Stats items={data.changes} />}
        <button title="Refresh" className="icon" onClick={refresh}>
          <RefreshCw />
        </button>
        {scope === 'Uncommitted' && (
          <button title="Draft a review request" onClick={ask}>
            <ScanSearch /> Ask Claude
          </button>
        )}
      </header>
      <div className="paths">
        {data?.note && <p>{data.note}</p>}
        {!data?.changes.length && !data?.note && (
          <p>
            {data
              ? 'No changes'
              : scope === 'Last turn'
                ? 'No turn snapshot in this session.'
                : 'Reading changes…'}
          </p>
        )}
        {data?.changes.map((a) => (
          <button
            key={a.path}
            data-file={a.path}
            title={a.path}
            className={'row ' + (a.path === file ? 'selected' : '')}
            onClick={() => setFile(a.path)}
          >
            <FileCode2 />
            <span className="truncate">
              {a.old && a.old + ' → '}
              {a.path}
            </span>
            {a.binary ? <small>Binary</small> : <Stats items={[a]} />}
            <b>{a.status}</b>
          </button>
        ))}
      </div>
      {item && (
        <>
          <header data-file={file}>
            <span className="truncate">{file}</span>
            {item.status !== 'D' && (
              <button className="icon" title="Open in editor" onClick={() => window.base.edit(cwd, file)}>
                <ArrowUpRight />
              </button>
            )}
          </header>
          <pre>
            {patch.split('\n').map((l, i) => (
              <div
                key={i}
                className={
                  l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : l.startsWith('@@') ? 'hunk' : ''
                }
              >
                {l || ' '}
              </div>
            ))}
          </pre>
        </>
      )}
    </section>
  )
}
