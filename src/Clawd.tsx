import { useEffect, useRef, useState } from 'react'
import type { Chat } from './state'

export interface BuddyFrame {
  source: string
  caption: string
}
export type BuddyEvent =
  | { type: 'turn.start'; at: number }
  | { type: 'turn.complete' | 'turn.abort' | 'ui.message' }
  | { type: 'tool.call'; at: number; tool: string; file_path: string }

export function Clawd({
  turn,
  status,
  onAvailable,
}: Pick<Chat, 'turn' | 'status'> & { onAvailable: (ready: boolean) => void }) {
  const [frame, show] = useState<BuddyFrame>()
  const worker = useRef<Worker | null>(null)
  const working = useRef(false)
  function emit(event: BuddyEvent) {
    worker.current?.postMessage(event)
  }
  useEffect(() => {
    const w = new Worker('./buddy-worker.js', { type: 'module' })
    worker.current = w
    let ready = false
    w.onmessage = ({ data }) => {
      if (!ready) onAvailable(!!data)
      ready = !!data
      show(data)
    }
    return () => {
      w.terminate()
      worker.current = null
    }
  }, [onAvailable])
  useEffect(() => {
    if (turn) emit({ type: 'turn.start', at: turn.started })
    else if (working.current) emit({ type: status === 'done' ? 'turn.complete' : 'turn.abort' })
    working.current = !!turn
  }, [turn, status === 'done'])
  const tool = turn?.tool
  useEffect(() => {
    if (tool) emit({ type: 'tool.call', at: tool.at, tool: tool.name, file_path: tool.file })
  }, [tool])
  if (!frame) return null
  return (
    <div className="clawd">
      {frame.caption && <span className="truncate">{frame.caption}</span>}
      <img
        alt="Clawd"
        draggable={false}
        src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(frame.source)}
        onPointerDown={(e) => {
          e.preventDefault()
          if (e.button === 0) emit({ type: 'ui.message' })
        }}
      />
    </div>
  )
}
