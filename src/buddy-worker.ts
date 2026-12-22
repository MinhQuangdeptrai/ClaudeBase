import type { BuddyEvent, BuddyFrame } from './Clawd'

// One worker per visible composer. The external renderer has module-scoped
// state, so switching sessions also drops its clocks and any pending frames.
type Hook = (host: unknown, event: object, next: () => void) => Promise<unknown>
type Register = (
  on: (name: string, filter: Hook | { component?: string }, handler?: Hook) => void,
  options: object,
) => void

async function connect() {
  const url = 'clawdbuddy://local/register.js'
  const { register }: { register: Register } = await import(url)
  const handlers = new Map<string, Hook>()
  register(
    (name, filter, fn) => {
      if (typeof filter === 'function') handlers.set(name, filter)
      else if (filter.component === 'AbovePrompt' && fn) handlers.set(name, fn)
    },
    { language: navigator.language.startsWith('zh') ? 'zh' : 'en' },
  )
  let eventTime: number | undefined
  const host = {
    clock: {
      now: () => eventTime ?? Date.now(),
      every: (ms: number, tick: () => void) => {
        // The 20 ms clock is solely for the optional runner game.
        if (ms !== 20) setInterval(tick, ms)
      },
    },
    store: { get: (key: string) => (key === 'scene' ? { on: false } : undefined) },
    state: { get: async () => undefined },
    command: { register: () => {} },
    ui: {
      invalidate: render,
      resolve: () => ({
        Svg: ({ source }: BuddyFrame) => ({ source }),
        Text: ({ children }: { children: string[] }) => ({ caption: children.join('') }),
        Box: ({ children }: { children: Partial<BuddyFrame>[] }) =>
          Object.assign({ caption: '' }, ...children),
      }),
    },
  }
  const call = (name: string, data: object) => handlers.get(name)!(host, data, () => {})
  async function render() {
    const frame = await call('ui.render', { surface: 'desktop', props: {} })
    if (frame) postMessage(frame)
  }
  await call('session.start', {})
  await render()
  return async (event: BuddyEvent) => {
    eventTime = 'at' in event ? event.at : undefined
    await call(event.type, event.type === 'ui.message' ? { element: 'clawd', data: { poke: true } } : event)
    eventTime = undefined
    if (event.type === 'turn.start' || event.type === 'tool.call') await render()
  }
}
const ready = connect().catch(() => {
  console.warn('Clawd Buddy local renderer unavailable. See docs/CLAWD.md.')
  postMessage(null)
  self.close()
})
self.onmessage = async ({ data }) => {
  const accept = await ready
  if (accept) await accept(data)
}
