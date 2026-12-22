// Animation decoder and reactions adapted from yuyongyan's Claude Pet (MIT).
// See docs/Claude-Pet-LICENSE.txt and NOTICE. All pixel and clip data stays external.
import { useState, useRef, useEffect, useContext, createContext } from 'react'
import type { Library, Sprite } from './pet-source'
import type { Chat } from './state'
export const Motion = createContext(true)
let source: Promise<Library | null> | undefined
const cache = new WeakMap<Sprite, Uint8Array[]>()
export function decode(t: Sprite) {
  const cached = cache.get(t)
  if (cached) return cached
  const a = t.a0[2] ? t.a0 : [0, 0, t.w, t.h]
  const ox = Math.round(20 - a[0] - a[2] / 2),
    oy = 40 - a[1] - a[3]
  const index = (c: string) => (c === '.' ? 255 : parseInt(c, 36))
  const raw = Uint8Array.from(t.base.split('').map(index))
  const frames: Uint8Array[] = []
  for (const delta of ['', ...t.deltas]) {
    if (!delta && frames.length) {
      frames.push(frames.at(-1)!)
      continue
    }
    if (delta)
      for (const token of delta.split(',')) raw[parseInt(token.slice(0, -1), 36)] = index(token.at(-1)!)
    const frame = new Uint8Array(48 * 40).fill(255)
    raw.forEach((k, i) => {
      const x = ox + (i % t.w),
        y = oy + Math.floor(i / t.w)
      if (x >= 0 && x < 48 && y >= 0 && y < 40) frame[y * 48 + x] = k
    })
    frames.push(frame)
  }
  cache.set(t, frames)
  return frames
}
export function palette(t: Sprite, superMode: boolean, color?: string) {
  const body = superMode ? '#a879ef' : color
  return t.palette.map((c) => {
    if (!body) return c
    if (c === '#141413' || c === '#000000') return superMode ? '#ffffff' : c
    if (c === '#d97757' || c === '#d87656') return body
    if (c === '#bf694d' || c === '#be684d')
      return superMode
        ? '#895acb'
        : '#' +
            body
              .slice(1)
              .match(/../g)!
              .map((x) =>
                Math.round(parseInt(x, 16) * 0.83)
                  .toString(16)
                  .padStart(2, '0'),
              )
              .join('')
    return c
  })
}
const choose = (names: string) => {
  const list = names.split(' ')
  return list[Math.floor(Math.random() * list.length)]
}
const cheer = 'danceOnce startHop excitedPick wave Jumping hula breakOnce turning'
const idle =
  'sway sway sway lookAround lookAround lookAround LookingAroundEyesOnly LookingAroundEyesOnly turning turning turning point point point wave wave wave danceOnce danceOnce danceOnce excitedPick excitedPick hula hula startHop startHop Jumping Jumping breakOnce breakOnce thinking lightbulb meditate danceCine confettiCine sparkCine facepalm Dizzy breakCine'
type Phase = 'idle' | 'working' | 'waiting' | 'static' | 'done' | 'failed' | 'stopped'
type Props = {
  phase?: Phase
  superMode?: boolean
  color?: string
  large?: boolean
  onAvailable?: (v: boolean) => void
  beat?: Chat['beat']
}
export function Pet({ phase = 'static', superMode = false, color, large, onAvailable, beat }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [lib, set] = useState<Library | null>()
  const [caption, say] = useState('')
  const [motion, allow] = useState(!matchMedia('(prefers-reduced-motion: reduce)').matches)
  const animate = useContext(Motion) && motion
  const [purple, recolor] = useState(superMode)
  const last = useRef(superMode)
  const phaseRef = useRef<Phase>(phase)
  const actions = useRef({ play: (_name: string) => {}, paint: () => {} })
  const colors = useRef({ purple, color })
  colors.current = { purple, color }
  const taps = useRef({ count: 0, at: 0 })
  const timeout = useRef<number>(undefined)
  const recent = useRef(0)
  useEffect(() => {
    let live = true
    ;(source ??= window.base.pet()).then((data) => {
      if (live) {
        set(data)
        onAvailable?.(!!data)
      }
    })
    return () => {
      live = false
      clearTimeout(timeout.current)
    }
  }, [])
  useEffect(() => {
    if (!large) return
    const query = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => allow(!query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [large])
  useEffect(() => {
    const node = ref.current
    if (!node || !lib || !animate || !large || last.current === superMode) {
      last.current = superMode
      recolor(superMode)
      return
    }
    last.current = superMode
    const fx = node.animate(
      [
        { transform: 'scale(1)', filter: 'brightness(1)' },
        { transform: 'scale(1.08,.72)', offset: 0.16 },
        ...[-3, 3, -3, 3, -2, 2].map((x, i) => ({
          transform: 'translateX(' + x + 'px) scaleY(.88)',
          offset: 0.22 + i * 0.066,
        })),
        { filter: 'brightness(1.8)', transform: 'scale(1)', offset: 0.57 },
        { filter: 'brightness(1.1)', transform: 'scale(1.12)', offset: 0.76 },
        { transform: 'scale(1)', filter: 'brightness(1)' },
      ],
      { duration: 700 },
    )
    const id = setTimeout(() => recolor(superMode), 390)
    return () => {
      clearTimeout(id)
      fx.cancel()
    }
  }, [lib, superMode, animate, large])
  useEffect(() => {
    actions.current.paint()
  }, [purple, color])
  useEffect(() => {
    if (!lib || !ref.current) return
    const node = ref.current,
      ctx = node.getContext('2d')!
    let timer: number,
      draw = () => {}
    const previous = phaseRef.current
    phaseRef.current = phase
    function play(name: string) {
      clearTimeout(timer)
      const clip =
        name === 'stand'
          ? { sp: 'Swaying', start: 0, end: 0, fps: 1 }
          : lib!.clips[name] || { sp: name, start: 0, end: undefined, fps: lib!.sprites[name].fps }
      const sprite = lib!.sprites[clip.sp],
        frames = decode(sprite)
      const end = name === 'laptop' ? 33 : name === 'desktop' ? 75 : (clip.end ?? frames.length - 1)
      let n = clip.start
      node.dataset.clip = name
      draw = () => {
        ctx.clearRect(0, 0, 48, 40)
        const pal = palette(sprite, colors.current.purple, colors.current.color)
        frames[n].forEach((p, i) => {
          if (p !== 255) {
            ctx.fillStyle = pal[p]
            ctx.fillRect(i % 48, Math.floor(i / 48), 1, 1)
          }
        })
        node.dataset.frame = String(n)
      }
      const step = () => {
        draw()
        if (!animate || phase === 'static') return
        if (name === 'stand') {
          if (large && phase !== 'stopped')
            timer = window.setTimeout(
              () => play(phase === 'waiting' ? 'wave' : choose(idle)),
              5000 + Math.random() * 8000,
            )
          return
        }
        timer = window.setTimeout(() => {
          if (n < end) n++
          else if (name === 'laptop' && phase === 'working') n = clip.start
          else {
            play(
              name === 'laptopOut' && phase === 'done'
                ? choose(cheer)
                : phase === 'working'
                  ? 'laptop'
                  : 'stand',
            )
            return
          }
          step()
        }, 1000 / clip.fps)
      }
      step()
    }
    actions.current = { play, paint: () => draw() }
    play(
      !animate
        ? 'stand'
        : phase === 'working'
          ? 'laptop'
          : phase === 'waiting'
            ? 'wave'
            : previous === 'working' || previous === 'waiting'
              ? phase === 'done'
                ? 'laptopOut'
                : phase === 'failed'
                  ? 'disappointed'
                  : 'stand'
              : 'stand',
    )
    return () => clearTimeout(timer)
  }, [lib, phase, animate, large])
  useEffect(() => {
    if (!animate || !beat || phase !== 'working') return
    if (beat.failed) {
      actions.current.play(choose('disappointed facepalm Dizzy'))
      return
    }
    if (Date.now() - recent.current < 3000 || Math.random() >= 0.6) return
    recent.current = Date.now()
    const tool = beat.name
    actions.current.play(
      choose(
        /^(Read|Grep|Glob|WebFetch|WebSearch)$/.test(tool)
          ? 'LookingAroundEyesOnly LookingAroundEyesOnly lookAround lookAround point lightbulb'
          : /^(Write|Edit|MultiEdit|NotebookEdit)$/.test(tool)
            ? 'excitedPick excitedPick startHop startHop point lightbulb'
            : tool === 'Bash'
              ? 'point point LookingAroundEyesOnly LookingAroundEyesOnly startHop turning'
              : /^(Agent|Task)$/.test(tool)
                ? 'wave wave point Jumping'
                : 'turning point sway',
      ),
    )
  }, [beat])
  if (!lib) return large ? null : <i className="mark" />
  const pet = (
    <canvas
      width={48}
      height={40}
      className={'pet ' + (purple ? 'super' : '')}
      ref={ref}
      aria-label={purple ? 'Super Clawd' : 'Clawd'}
      onPointerDown={
        large
          ? (e) => {
              if (e.button !== 0 || !animate) return
              e.preventDefault()
              const now = Date.now(),
                n = taps.current.at + 1500 > now ? taps.current.count + 1 : 1
              taps.current = { at: now, count: n >= 4 ? 0 : n }
              actions.current.play(n >= 4 ? 'Dizzy' : n === 1 ? 'wave' : 'startHop')
              say(n >= 4 ? 'whoa… dizzy' : n === 1 ? 'hehe~' : 'hey!')
              clearTimeout(timeout.current)
              timeout.current = window.setTimeout(() => say(''), 1500)
            }
          : undefined
      }
    />
  )
  return large ? (
    <div className="clawd">
      {caption && <span>{caption}</span>}
      {pet}
    </div>
  ) : (
    pet
  )
}
export function Clawd({ chat: c, onAvailable }: { chat: Chat; onAvailable: (v: boolean) => void }) {
  const phase =
    c.status === 'running'
      ? c.approvals.length || c.waiting
        ? 'waiting'
        : c.turn
          ? 'working'
          : 'idle'
      : c.status === 'stopping'
        ? 'stopped'
        : c.status
  return <Pet large phase={phase} superMode={c.confirmedUltra} onAvailable={onAvailable} beat={c.beat} />
}
