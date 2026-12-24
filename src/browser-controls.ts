import type { PanelCommand } from './panel-tools'
export type PageAction = Exclude<PanelCommand, { panel: string }>

// Serialized as a fixed function for Electron's isolated world. Never evaluate model/page code.
export function pageAction(input: PageAction, lease: string) {
  type Target = { el: HTMLElement; signature: string; form: HTMLFormElement | null }
  const state = globalThis as typeof globalThis & {
    targets?: Map<string, Target>
    lease?: string
    cursorTimer?: number
  }
  const showCursor = (x: number, y: number, kind: 'click' | 'fill' | 'select' | 'enter') => {
    try {
      const id = '__cb_agent_cursor__'
      let el = document.getElementById(id)
      if (!el) {
        el = document.createElement('div')
        el.id = id
        el.setAttribute('aria-hidden', 'true')
        el.style.cssText =
          'position:fixed;left:0;top:0;pointer-events:none;z-index:2147483647;' +
          'transition:transform 180ms cubic-bezier(0.22,1,0.36,1),opacity 240ms ease;' +
          'opacity:0;display:flex;align-items:flex-start;gap:2px;will-change:transform,opacity;'
        el.innerHTML =
          '<svg width="20" height="20" viewBox="0 0 24 24" style="filter:drop-shadow(0 1px 3px rgba(0,0,0,0.5))">' +
          '<path d="M5 3l14 9-6.2 1.2L10 19.5z" fill="#e86f4c" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>' +
          '<span style="margin-top:12px;margin-left:-4px;background:#e86f4c;color:#fff;font:600 10px/1 system-ui,sans-serif;padding:3px 6px;border-radius:999px;box-shadow:0 2px 6px rgba(0,0,0,0.35);">Claude</span>'
        document.documentElement.appendChild(el)
      }
      el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
      el.style.opacity = '1'
      if (kind === 'click' || kind === 'fill') {
        const rid = '__cb_agent_ripple__'
        document.getElementById(rid)?.remove()
        const ring = document.createElement('div')
        ring.id = rid
        ring.setAttribute('aria-hidden', 'true')
        ring.style.cssText =
          `position:fixed;left:${Math.round(x - 12)}px;top:${Math.round(y - 12)}px;` +
          'width:24px;height:24px;border-radius:999px;border:2px solid #e86f4c;' +
          'pointer-events:none;z-index:2147483646;opacity:0.95;transform:scale(0.6);' +
          'transition:transform 360ms ease-out,opacity 360ms ease-out;'
        document.documentElement.appendChild(ring)
        requestAnimationFrame(() => {
          ring.style.transform = 'scale(1.6)'
          ring.style.opacity = '0'
        })
        window.setTimeout(() => ring.remove(), 420)
      }
      if (state.cursorTimer) window.clearTimeout(state.cursorTimer)
      state.cursorTimer = window.setTimeout(() => {
        const cur = document.getElementById(id)
        if (cur) cur.style.opacity = '0'
      }, 3500)
    } catch {}
  }
  const usable = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect()
    if (
      !(
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom > 0 &&
        rect.top < innerHeight &&
        rect.left < innerWidth &&
        rect.right > 0 &&
        el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
        !el.closest('[hidden],[inert]')
      )
    )
      return false
    if (el.getAttribute('aria-hidden') === 'true') return false
    const ariaHidden = el.closest('[aria-hidden="true"]')
    if (ariaHidden) {
      const inDialog = el.closest('[role="dialog"],[role="alertdialog"],[aria-modal="true"],dialog[open]')
      if (inDialog && ariaHidden.contains(inDialog)) return true
      const cx = (Math.max(0, rect.left) + Math.min(innerWidth, rect.right)) / 2
      const cy = (Math.max(0, rect.top) + Math.min(innerHeight, rect.bottom)) / 2
      const hit = document.elementFromPoint(cx, cy)
      return !!hit && (el.contains(hit) || hit.closest('button,a,label,[role=button]') === el)
    }
    return true
  }
  const field = (el: HTMLElement) =>
    el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
  const sensitive = (el: HTMLElement) =>
    el.matches('input[type=password],input[type=file],input[type=hidden]') ||
    /password|passcode|one-time|otp|credit.card|card.number|cc-|cvc|cvv|secret|token/i.test(
      [
        el.id,
        el.getAttribute('name'),
        el.getAttribute('autocomplete'),
        el.getAttribute('placeholder'),
        el.getAttribute('aria-label'),
      ].join(' '),
    )
  const label = (el: HTMLElement) =>
    (
      el.getAttribute('aria-label') ||
      el.getAttribute('placeholder') ||
      (field(el) ? el.labels?.[0]?.innerText : el.innerText) ||
      el.title ||
      el.getAttribute('name') ||
      el.id ||
      ''
    )
      .trim()
      .slice(0, 120)
  const owner = (el: HTMLElement) => (field(el) || el instanceof HTMLButtonElement ? el.form : null)
  const signature = (el: HTMLElement) => {
    const form = owner(el)
    return JSON.stringify([
      location.href,
      el.tagName,
      el.getAttribute('type'),
      el.getAttribute('href'),
      label(el),
      el.getAttribute('name'),
      el.getAttribute('formaction'),
      el.getAttribute('formmethod'),
      form?.getAttribute('action'),
      form?.getAttribute('method'),
    ])
  }
  if ('ref' in input) {
    const target = state.lease === lease && state.targets?.get(input.ref)
    if (
      !target ||
      !target.el.isConnected ||
      sensitive(target.el) ||
      owner(target.el) !== target.form ||
      signature(target.el) !== target.signature ||
      target.el.matches(':disabled,[aria-disabled=true]')
    )
      return { error: 'Stale or restricted control. Request a new snapshot.' }
    const el = target.el
    let rect = el.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0 && (rect.bottom <= 0 || rect.top >= innerHeight)) {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
      rect = el.getBoundingClientRect()
    }
    if (!usable(el)) return { error: 'Stale or restricted control. Request a new snapshot.' }
    const left = Math.max(0, rect.left)
    const right = Math.min(innerWidth, rect.right)
    const top = Math.max(0, rect.top)
    const bottom = Math.min(innerHeight, rect.bottom)
    const w = right - left
    const h = bottom - top
    const candidates: Array<[number, number]> = [
      [left + w / 2, top + h / 2],
      [left + w * 0.25, top + h * 0.5],
      [left + w * 0.75, top + h * 0.5],
      [left + w * 0.5, top + h * 0.25],
      [left + w * 0.5, top + h * 0.75],
    ]
    let x = left + w / 2
    let y = top + h / 2
    let hitOk = false
    for (const [cx, cy] of candidates) {
      const hit = document.elementFromPoint(cx, cy)
      if (
        hit &&
        (el.contains(hit) ||
          hit.closest('button,a,label,[role=button],[role=radio],[role=checkbox],[role=option],[role=switch]') ===
            el)
      ) {
        x = cx
        y = cy
        hitOk = true
        break
      }
    }
    if (!hitOk) return { error: 'Control is obscured. Scroll or ask the user.' }
    if (input.action === 'click') {
      showCursor(x, y, 'click')
      // Only retire the clicked ref so sibling controls on the page stay usable without re-snapshotting.
      state.targets?.delete(input.ref)
      return { x, y }
    }
    if (input.action === 'select' && el instanceof HTMLSelectElement) {
      const option = Array.from(el.options).find((o) => !o.matches(':disabled') && o.label === input.text)
      if (!option) return { error: 'Option unavailable' }
      showCursor(x, y, 'select')
      el.selectedIndex = option.index
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    } else if (
      (el instanceof HTMLTextAreaElement ||
        (el instanceof HTMLInputElement &&
          ['text', 'search', 'email', 'url', 'tel', 'number'].includes(el.type))) &&
      !el.readOnly
    ) {
      el.focus()
      if (input.action === 'enter') {
        showCursor(x, y, 'enter')
        state.targets?.clear()
        return { enter: document.activeElement === el }
      }
      if (input.action !== 'fill' || typeof input.text !== 'string') return { error: 'Text required' }
      showCursor(x, y, 'fill')
      const proto =
        el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
      if (setter) setter.call(el, input.text)
      else el.value = input.text
      try {
        el.dispatchEvent(new InputEvent('input', { bubbles: true, data: input.text, inputType: 'insertText' }))
      } catch {
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }
      el.dispatchEvent(new Event('change', { bubbles: true }))
    } else return { error: 'Unsupported field. Ask the user to operate it.' }
    // Other controls still require the same live node, lease, signature and hit test.
    state.targets?.delete(input.ref)
    return { dispatched: input.action }
  }
  if (input.action === 'scrollDown' || input.action === 'scrollUp')
    window.scrollBy({
      top: innerHeight * 0.8 * (input.action === 'scrollDown' ? 1 : -1),
      behavior: 'instant',
    })
  const targets = new Map<string, Target>()
  state.targets = targets
  state.lease = lease
  const prefix = crypto.randomUUID().slice(0, 8)
  const controls = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  let text = '',
    count = 0,
    node: Node | null
  while ((node = walker.nextNode()) && ++count < 30000) {
    if (
      node instanceof HTMLElement &&
      controls.length < 150 &&
      node.matches(
        'a[href],button,input,textarea,select,summary,[role=button],[role=link],[role=tab],[role=checkbox],[role=radio],[role=option],[role=switch],[role=menuitem],label[for]',
      ) &&
      !sensitive(node) &&
      usable(node)
    ) {
      const ref: string = prefix + '-' + controls.length
      targets.set(ref, { el: node, signature: signature(node), form: owner(node) })
      controls.push({
        ref,
        role: node.getAttribute('role') || node.getAttribute('type') || node.localName,
        label: label(node),
        checked:
          node instanceof HTMLInputElement
            ? node.checked
            : node.getAttribute('aria-checked') === 'true'
              ? true
              : undefined,
        options:
          node instanceof HTMLSelectElement
            ? Array.from(node.options)
                .slice(0, 20)
                .map((o) => o.label.slice(0, 60))
            : undefined,
      })
    } else if (
      node.nodeType === Node.TEXT_NODE &&
      text.length < 12000 &&
      node.parentElement &&
      node.nodeValue?.trim() &&
      !node.parentElement.closest('script,style,noscript,input,textarea,select,[contenteditable]') &&
      usable(node.parentElement)
    ) {
      text += node.nodeValue.trim().slice(0, 12000 - text.length) + '\n'
    }
  }
  return {
    untrustedPage: true,
    title: document.title.slice(0, 160),
    url: location.origin + location.pathname.slice(0, 512),
    text,
    controls,
    scrollY,
    scrollHeight: document.documentElement.scrollHeight,
    viewportHeight: innerHeight,
  }
}
