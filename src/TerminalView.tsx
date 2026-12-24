import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { Copy, Eraser, RotateCcw, SquareTerminal, Trash2 } from 'lucide-react'
import type { TerminalEvent } from './terminal'
import { NATIVE_SWARM_BOARD_KEY, nativeAgyBoardHint } from './swarm'

interface Props {
  cwd: string
  visible: boolean
  onChat?: () => void
  onInputReady?: () => void
  onClose: () => void
  native?: import('./api').NativeLaunch
  onExit?: (code: number, reason?: string) => void
  command?: string
  swarmBoardRequest?: number
}

export function TerminalView(props: Props) {
  return <Session key={props.cwd + ':' + props.native?.id} {...props} />
}

function Session({
  cwd,
  visible,
  onChat,
  onClose,
  native,
  onExit,
  onInputReady,
  command,
  swarmBoardRequest,
}: Props) {
  const claude = !!native
  const host = useRef<HTMLDivElement>(null)
  const term = useRef<Terminal | null>(null)
  const id = useRef('')
  const agy = !!native && 'runtime' in native && native.runtime === 'agy'
  const boardHandled = useRef<number>(undefined)
  const [boardReady, setBoardReady] = useState(false)
  const [mounted, mount] = useState(visible || claude)
  const [restart, reload] = useState(0)
  const [status, setStatus] = useState('Starting…')
  const [ended, end] = useState(false)
  const [selection, selected] = useState(false)
  const [pending, confirm] = useState('')
  const [warning, warn] = useState('')
  const api = window.base
  function copy() {
    const data = term.current?.getSelection()
    if (data) void window.base.copyText(data).catch(() => warn('Unable to copy the selection.'))
  }
  useEffect(() => {
    if (visible) mount(true)
  }, [visible])
  useLayoutEffect(() => {
    const el = host.current
    if (!el || !mounted || !cwd) return
    let closed = false
    setStatus('Starting…')
    setBoardReady(false)
    end(false)
    selected(false)
    confirm('')
    warn('')
    const palette = () => {
      const style = getComputedStyle(el)
      const color = (name: string) => style.getPropertyValue('--' + name).trim()
      return {
        background: color('bg'),
        foreground: color('text'),
        cursor: color('brand'),
        cursorAccent: color('bg'),
        selectionBackground: color('brand') + '55',
      }
    }
    const terminal = (term.current = new Terminal({
      theme: palette(),
      fontFamily: '"Cascadia Mono", Consolas, monospace',
      fontSize: 13,
      lineHeight: 1.15,
      cursorBlink: true,
      minimumContrastRatio: 4.5,
      scrollback: 4000,
      logLevel: 'off',
      windowsPty: { backend: 'conpty' },
      linkHandler: { activate: () => {} },
      disableStdin: true,
    }))
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    terminal.open(el)
    const updatePalette = () => {
      terminal.options.theme = palette()
    }
    const app = el.closest('.app')
    const observer = new MutationObserver(updatePalette)
    if (app) observer.observe(app, { attributes: true, attributeFilter: ['class'] })
    const theme = window.matchMedia('(prefers-color-scheme: dark)')
    theme.addEventListener('change', updatePalette)
    const size = () => {
      if (closed || !el.clientWidth || !el.clientHeight) return
      const proposed = fit.proposeDimensions()
      if (proposed)
        terminal.resize(Math.min(500, Math.max(2, proposed.cols)), Math.min(300, Math.max(1, proposed.rows)))
    }
    size()
    const resize = new ResizeObserver(size)
    resize.observe(el)
    window.addEventListener('resize', size)
    terminal.onResize(({ cols, rows }) => {
      if (id.current)
        void api.terminalResize(id.current, cols, rows).catch(() => warn('Terminal resize failed.'))
    })
    terminal.onSelectionChange(() => selected(terminal.hasSelection()))
    terminal.attachCustomKeyEventHandler((e) => {
      if (e.ctrlKey && e.key === 'Tab') return false
      if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'c' && terminal.hasSelection()) {
        if (e.type === 'keydown') {
          e.preventDefault()
          copy()
        }
        return false
      }
      if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'v') return false
      return true
    })
    const paste = (event: ClipboardEvent) => {
      event.stopPropagation()
      event.preventDefault()
      if (!id.current) return
      const text = event.clipboardData?.getData('text/plain') || ''
      if (!text) return
      if (text.length > 120000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(text)) {
        warn('Paste plain text under 120,000 characters without control codes.')
        return
      }
      const clean = text.replace(/\t/g, ' ').replace(/[\r\n]+$/, '')
      if (/[\r\n]/.test(clean)) confirm(clean.replace(/\r\n?|\n/g, ' '))
      else if (clean) terminal.paste(clean)
    }
    el.addEventListener('paste', paste, true)
    terminal.onData((data) => {
      if (id.current)
        void api.terminalInput(id.current, data).catch(() => warn('Unable to send input to this terminal.'))
    })
    const waiting: TerminalEvent[] = []
    let starting = true
    let nativeBoardAvailable = false
    function checkNativeBoard() {
      if (closed || nativeBoardAvailable) return
      const buffer = terminal.buffer.active
      for (let n = buffer.baseY + Math.max(0, terminal.rows - 14); n < buffer.baseY + terminal.rows; n++) {
        if (nativeAgyBoardHint(buffer.getLine(n)?.translateToString(true))) {
          nativeBoardAvailable = true
          setBoardReady(true)
          break
        }
      }
    }
    const receive = (event: TerminalEvent) => {
      if (closed) return
      if (starting) {
        waiting.push(event)
        return
      }
      if (event.id !== id.current) return
      if (event.data) {
        terminal.write(event.data, agy && !nativeBoardAvailable ? checkNativeBoard : undefined)
        setStatus('')
      }
      if (event.exit !== undefined) {
        id.current = ''
        terminal.options.disableStdin = true
        setStatus('Exited · ' + event.exit)
        confirm('')
        end(true)
        onExit?.(event.exit)
      }
    }
    const off = api.onTerminal(receive)
    void api
      .terminalStart(cwd, terminal.cols, terminal.rows, native)
      .then((key) => {
        if (closed) return api.terminalClose(key)
        id.current = key
        starting = false
        terminal.options.disableStdin = false
        for (const event of waiting) receive(event)
        waiting.length = 0
        if (id.current) {
          onInputReady?.()
          if (el.clientWidth) terminal.focus()
          return api.terminalResize(key, terminal.cols, terminal.rows)
        }
      })
      .catch((e) => {
        if (closed) return
        starting = false
        waiting.length = 0
        if (!id.current) onExit?.(125, String(e))
        setStatus('Unavailable')
        warn(String(e).replace(/^Error: (?:Error invoking remote method '[^']+': Error: )?/, ''))
        end(true)
      })
    return () => {
      closed = true
      off()
      resize.disconnect()
      observer.disconnect()
      window.removeEventListener('resize', size)
      theme.removeEventListener('change', updatePalette)
      el.removeEventListener('paste', paste, true)
      terminal.dispose()
      term.current = null
      if (id.current) void api.terminalClose(id.current)
      id.current = ''
    }
  }, [cwd, claude, restart, mounted, api])
  useEffect(() => {
    const terminal = term.current
    if (!terminal) return
    if (visible) terminal.focus()
    else terminal.blur()
  }, [visible])
  function openBoard() {
    if (!agy || !id.current || status) return
    void api
      .terminalInput(id.current, NATIVE_SWARM_BOARD_KEY)
      .catch(() => warn('Unable to open the native Swarm Board.'))
    term.current?.focus()
  }
  useEffect(() => {
    if (
      !agy ||
      !visible ||
      !boardReady ||
      status ||
      !swarmBoardRequest ||
      boardHandled.current === swarmBoardRequest
    )
      return
    const timer = setTimeout(() => {
      boardHandled.current = swarmBoardRequest
      openBoard()
    }, 250)
    return () => clearTimeout(timer)
  }, [agy, visible, boardReady, status, swarmBoardRequest])
  const insert = claude && command && /^[a-zA-Z][a-zA-Z0-9_:-]{0,79}$/.test(command) ? command : ''
  return (
    <section
      className="cb-terminal"
      hidden={!visible}
      onKeyDown={(e) => {
        if (!(e.ctrlKey && e.key === 'Tab')) e.stopPropagation()
      }}
      onPaste={(e) => e.stopPropagation()}
    >
      <div className="term-actions">
        <SquareTerminal />
        <strong>{agy ? 'Antigravity' : claude ? 'Claude Code' : 'PowerShell'}</strong>
        {status && <span role="status">{status}</span>}
        <div />
        {ended && !native && (
          <button className="icon" title="Restart terminal" onClick={() => reload((n) => n + 1)}>
            <RotateCcw />
          </button>
        )}
        <button className="icon" title="Copy selection" disabled={!selection} onClick={copy}>
          <Copy />
        </button>
        <button
          className="icon"
          title="Clear scrollback"
          onClick={() => {
            term.current?.clear()
            term.current?.focus()
          }}
        >
          <Eraser />
        </button>
        {agy && (
          <button onClick={openBoard} disabled={!!status} title="Send Antigravity's native Alt+S shortcut">
            Swarm Board
          </button>
        )}
        {native && (
          <button
            disabled={!!status}
            title="Send Ctrl+C to this Native CLI"
            onClick={() => {
              if (id.current)
                void api
                  .terminalInput(id.current, '\x03')
                  .catch(() => warn('Could not interrupt this terminal.'))
            }}
          >
            Interrupt
          </button>
        )}
        {native ? (
          <button onClick={onChat} title="Keep Native CLI running">
            View Chat
          </button>
        ) : (
          <button className="icon" title="Close terminal and stop its processes" onClick={onClose}>
            <Trash2 />
          </button>
        )}
      </div>
      {insert && !ended && (
        <button
          className="term-insert"
          disabled={!!status}
          title="Insert without pressing Enter"
          onClick={() => {
            if (id.current) {
              term.current?.paste('/' + insert)
              term.current?.focus()
            }
          }}
        >
          Insert /{insert}
        </button>
      )}
      {warning && (
        <button className="term-warning" title="Dismiss" onClick={() => warn('')}>
          {warning}
        </button>
      )}
      {pending && (
        <div className="term-confirm">
          <span>Multiline paste</span>
          <pre>
            {pending.slice(0, 500)}
            {pending.length > 500 ? '…' : ''}
          </pre>
          <div>
            <button onClick={() => confirm('')}>Cancel</button>
            <button
              className="primary"
              onClick={() => {
                term.current?.paste(pending)
                confirm('')
                term.current?.focus()
              }}
            >
              Paste as one line
            </button>
          </div>
        </div>
      )}
      <div className="term-screen" ref={host} />
    </section>
  )
}
