import type { PanelCommand } from './panel-tools'
export type PageAction = Exclude<PanelCommand, { panel: string }>

// Serialized as a fixed function for Electron's isolated world. Never evaluate model/page code.
export function pageAction(input: PageAction, lease: string) {
  type Target = { el: HTMLElement; signature: string; form: HTMLFormElement | null }
  const state = globalThis as typeof globalThis & { targets?: Map<string, Target>; lease?: string }
  const usable = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect()
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.top < innerHeight &&
      rect.left < innerWidth &&
      rect.right > 0 &&
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
      !el.closest('[hidden],[inert],[aria-hidden="true"]')
    )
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
      !usable(target.el) ||
      sensitive(target.el) ||
      owner(target.el) !== target.form ||
      signature(target.el) !== target.signature ||
      target.el.matches(':disabled,[aria-disabled=true]')
    )
      return { error: 'Stale or restricted control. Request a new snapshot.' }
    const el = target.el
    const rect = el.getBoundingClientRect()
    const x = (Math.max(0, rect.left) + Math.min(innerWidth, rect.right)) / 2
    const y = (Math.max(0, rect.top) + Math.min(innerHeight, rect.bottom)) / 2
    if (!el.contains(document.elementFromPoint(x, y)))
      return { error: 'Control is obscured. Scroll or ask the user.' }
    if (input.action === 'click') {
      state.targets?.clear()
      return { x, y }
    }
    if (input.action === 'select' && el instanceof HTMLSelectElement) {
      const option = Array.from(el.options).find((o) => !o.matches(':disabled') && o.label === input.text)
      if (!option) return { error: 'Option unavailable' }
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
        state.targets?.clear()
        return { enter: document.activeElement === el }
      }
      if (input.action !== 'fill' || typeof input.text !== 'string') return { error: 'Text required' }
      el.value = input.text
      el.dispatchEvent(new Event('input', { bubbles: true }))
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
  while ((node = walker.nextNode()) && ++count < 20000) {
    if (
      node instanceof HTMLElement &&
      controls.length < 60 &&
      node.matches(
        'a[href],button,input,textarea,select,summary,[role=button],[role=link],[role=tab],[role=checkbox]',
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
        checked: node instanceof HTMLInputElement ? node.checked : undefined,
        options:
          node instanceof HTMLSelectElement
            ? Array.from(node.options)
                .slice(0, 20)
                .map((o) => o.label.slice(0, 60))
            : undefined,
      })
    } else if (
      node.nodeType === Node.TEXT_NODE &&
      text.length < 6000 &&
      node.parentElement &&
      node.nodeValue?.trim() &&
      !node.parentElement.closest('script,style,noscript,input,textarea,select,[contenteditable]') &&
      usable(node.parentElement)
    ) {
      text += node.nodeValue.trim().slice(0, 6000 - text.length) + '\n'
    }
  }
  return {
    untrustedPage: true,
    title: document.title.slice(0, 160),
    url: location.origin + location.pathname.slice(0, 512),
    text,
    controls,
    scrollY,
  }
}
