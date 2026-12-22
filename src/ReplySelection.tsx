import { useEffect, useState } from 'react'
import { Reply } from 'lucide-react'
import type { Chat } from './state'

type Quote = NonNullable<Chat['quote']>
export function ReplySelection({ attach }: { attach: (quote: Quote) => void }) {
  const [menu, set] = useState<{ quote: Quote; left: number; top: number }>()
  useEffect(() => {
    let dragging = false
    function read() {
      const selection = window.getSelection()
      if (dragging || !selection?.rangeCount || selection.isCollapsed) return set(undefined)
      const range = selection.getRangeAt(0)
      function source(node: Node) {
        const el = node instanceof Element ? node : node.parentElement
        if (el?.closest('header,.replyActions')) return
        return el?.closest<HTMLElement>('article[data-message]')
      }
      const article = source(range.startContainer)
      if (!article || article !== source(range.endContainer)) return set(undefined)
      let text = selection.toString()
      // Only replace a completely selected expression with the original TeX.
      const ancestor = range.commonAncestorContainer
      const formula = (ancestor instanceof Element ? ancestor : ancestor.parentElement)?.closest<HTMLElement>(
        '[data-tex]',
      )
      if (formula?.dataset.tex) {
        const whole = document.createRange()
        whole.selectNodeContents(formula)
        if (
          range.toString() === whole.toString() ||
          range.toString() === formula.querySelector('semantics > :first-child')?.textContent
        )
          text = formula.dataset.tex
      }
      const rect = range.getBoundingClientRect()
      if (!text.trim() || !rect.height) return set(undefined)
      set({
        quote: { text, message: article.dataset.message! },
        left: Math.min(innerWidth - 92, Math.max(6, rect.left)),
        top: rect.top > 54 ? rect.top - 40 : Math.min(innerHeight - 40, rect.bottom + 5),
      })
    }
    const start = (e: PointerEvent) => {
      if (!(e.target as Element)?.closest('.replySelection')) {
        dragging = true
        set(undefined)
      }
    }
    const finish = () => {
      dragging = false
      read()
    }
    const hide = () => set(undefined)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && document.querySelector('.replySelection')) {
        e.preventDefault()
        hide()
      }
    }
    document.addEventListener('pointerdown', start, true)
    document.addEventListener('pointerup', finish)
    document.addEventListener('pointercancel', finish)
    document.addEventListener('selectionchange', read)
    document.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', start, true)
      document.removeEventListener('pointerup', finish)
      document.removeEventListener('pointercancel', finish)
      document.removeEventListener('selectionchange', read)
      document.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
      document.removeEventListener('keydown', key, true)
    }
  }, [])
  return menu ? (
    <button
      className="replySelection"
      style={{ top: menu.top, left: menu.left }}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        window.getSelection()?.removeAllRanges()
        set(undefined)
        attach(menu.quote)
      }}
    >
      <Reply />
      Reply
    </button>
  ) : null
}
