// Animation decoder and reactions adapted from yuyongyan's Claude Pet (MIT).
// See docs/Claude-Pet-LICENSE.txt and NOTICE. All pixel and clip data stays external.
import { useState, useRef, useEffect, useContext, createContext } from 'react'
import type { Library, Sprite } from './pet-source'
import type { Chat } from './state'
export const Motion = createContext(true)
let source: Promise<Library | null> | undefined
export async function locatePet() {
  const data = await window.base.pet(true)
  if (data) {
    source = Promise.resolve(data)
    window.dispatchEvent(new Event('pet-ready'))
  }
}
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
  const animate = useContext(Motion)
  const lane = useRef({ x: -1, dir: -1 })
  const [purple, recolor] = useState(superMode)
  const swarm = large && purple && phase === 'working'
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
    const load = () =>
      void (source ??= window.base.pet().catch(() => null)).then((data) => {
        if (live) {
          set(data)
          onAvailable?.(!!data)
        }
        if (!data) source = undefined
      })
    load()
    window.addEventListener('pet-ready', load)
    return () => {
      live = false
      window.removeEventListener('pet-ready', load)
      clearTimeout(timeout.current)
    }
  }, [])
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
    // Cache only the active clip. Switching palette updates the same frame.
    const host = large ? node.parentElement! : null
    const track = host?.parentElement
    const pos = lane.current
    const idleMode = large && ['idle', 'done', 'failed', 'stopped'].includes(phase)
    let max = 0,
      walk: Animation | undefined,
      cycle: Animation | undefined
    const stopWalk = () => {
      if (cycle) {
        cycle.cancel()
        cycle = undefined
        node.style.backgroundImage = ''
        node.style.backgroundSize = ''
      }
      if (!host || !walk) return
      if (track?.clientWidth && host.isConnected)
        pos.x = host.getBoundingClientRect().left - track.getBoundingClientRect().left - track.clientLeft
      walk.onfinish = null
      walk.cancel()
      walk = undefined
      place()
    }
    function place() {
      if (!host || !track?.clientWidth) return
      max = Math.max(0, track.clientWidth - host.offsetWidth)
      const inset = swarm ? Math.min(50, max / 2) : 0
      pos.x = Math.max(inset, Math.min(max - inset, pos.x < 0 ? max : pos.x))
      host.style.transform = 'translateX(' + pos.x + 'px)'
    }
    place()
    const resize = new ResizeObserver(() => {
      if (!track?.clientWidth) return
      if (track && host && max === Math.max(0, track.clientWidth - host.offsetWidth)) return
      const moving = !!walk
      stopWalk()
      place()
      if (moving) play('walk')
    })
    if (track) resize.observe(track)
    const previous = phaseRef.current
    phaseRef.current = phase
    function play(name: string) {
      clearTimeout(timer)
      stopWalk()
      if (name === 'walk' && host && max > 0) {
        if (pos.x < 1) pos.dir = 1
        else if (pos.x > max - 1) pos.dir = -1
        const end = pos.dir > 0 ? max : 0
        node.style.scale = pos.dir + ' 1'
        const fps = lib!.clips.walk.fps
        const steps = Math.max(4, Math.round(Math.abs(pos.x - end) * 0.015 * fps))
        walk = host.animate(
          [{ transform: host.style.transform }, { transform: 'translateX(' + end + 'px)' }],
          { duration: (steps * 1000) / fps, easing: 'steps(' + steps + ')', fill: 'forwards' },
        )
        walk.onfinish = () => {
          stopWalk()
          pos.x = end
          pos.dir *= -1
          place()
          play(Math.random() < 0.6 ? 'stand' : choose(idle))
        }
      } else node.style.scale = '1'
      const clip =
        name === 'stand'
          ? { sp: 'Swaying', start: 0, end: 0, fps: 1 }
          : lib!.clips[name] || { sp: name, start: 0, end: undefined, fps: lib!.sprites[name].fps }
      const sprite = lib!.sprites[clip.sp],
        frames = decode(sprite)
      const end = name === 'laptop' ? 33 : name === 'desktop' ? 75 : (clip.end ?? frames.length - 1)
      let n = clip.start
      const painted = new Map<number, ImageData>()
      let tone = colors.current.purple
      node.dataset.clip = name
      const raster = (n: number) => {
        if (tone !== colors.current.purple) {
          tone = colors.current.purple
          painted.clear()
        }
        let bitmap = painted.get(n)
        if (!bitmap) {
          bitmap = ctx.createImageData(48, 40)
          const pal = palette(sprite, tone, colors.current.color).map((hex) => parseInt(hex.slice(1), 16))
          const pixels = bitmap.data
          frames[n].forEach((p, i) => {
            if (p === 255) return
            const rgb = pal[p]
            pixels[i * 4] = rgb >> 16
            pixels[i * 4 + 1] = (rgb >> 8) & 255
            pixels[i * 4 + 2] = rgb & 255
            pixels[i * 4 + 3] = 255
          })
          painted.set(n, bitmap)
        }
        return bitmap
      }
      // Let Chromium repeat the original walking strip on the same clock
      // as the translation. No recurring JavaScript callback while walking.
      if (name === 'walk' && walk) {
        const count = end - clip.start + 1
        const strip = document.createElement('canvas')
        strip.width = count * 48
        strip.height = 40
        const pixels = strip.getContext('2d')!
        draw = () => {
          for (let i = 0; i < count; i++) pixels.putImageData(raster(clip.start + i), i * 48, 0)
          node.style.backgroundImage = 'url(' + strip.toDataURL() + ')'
          node.style.backgroundSize = count * 100 + '% 100%'
        }
        ctx.clearRect(0, 0, 48, 40)
        delete node.dataset.frame
        draw()
        cycle = node.animate(
          [{ backgroundPositionX: '0px' }, { backgroundPositionX: -count * node.clientWidth + 'px' }],
          { duration: (count * 1000) / clip.fps, easing: 'steps(' + count + ')', iterations: Infinity },
        )
        return
      }
      draw = () => {
        ctx.putImageData(raster(n), 0, 0)
        node.dataset.frame = String(n)
      }
      const step = () => {
        draw()
        if (!animate || phase === 'static') return
        if (name === 'stand') {
          if (idleMode || phase === 'waiting')
            timer = window.setTimeout(
              () => play(phase === 'waiting' ? 'wave' : 'walk'),
              phase === 'waiting' ? 7000 : 900 + Math.random() * 1300,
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
      swarm || !animate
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
              : idleMode
                ? 'walk'
                : 'stand',
    )
    return () => {
      resize.disconnect()
      clearTimeout(timer)
      stopWalk()
      actions.current = { play: () => {}, paint: () => {} }
    }
  }, [lib, phase, animate, large, swarm])
  useEffect(() => {
    if (swarm || !animate || !beat || phase !== 'working') return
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
  if (!lib)
    return large && lib === null ? (
      <button
        className="petMissing"
        title="Local Claude Pet sprites.ts missing or incompatible. Choose a supported copy."
        onClick={locatePet}
      >
        Claude Pet unavailable · Locate file
      </button>
    ) : null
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
              if (e.button !== 0 || !animate || swarm) return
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
      {swarm && <Workstations motion={animate} />}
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
          : 'static'
      : c.status === 'stopping'
        ? 'stopped'
        : c.status
  return (
    <Pet
      large
      phase={phase}
      superMode={c.confirmedUltra && !(c.status === 'running' && c.ultracode === false)}
      onAvailable={onAvailable}
      beat={c.beat}
    />
  )
}
function Workstations({ motion }: { motion: boolean }) {
  return (
    <div className={'workstations ' + (motion ? 'moving' : '')} aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <svg
          key={i}
          viewBox="0 0 34 18"
          shapeRendering="crispEdges"
          style={{
            animationDuration: 1800 + 170 * i + 'ms',
            animationDelay: -380 * i + 'ms',
            scale: i % 2 ? '-1 1' : '1',
          }}
        >
          <path
            d={
              i < 2
                ? 'M10 10H19V12H25V16H28V21H31V27H35 M16 14H22V18H25V23H28V30H35'
                : 'M9 11h8V9h7V7h11M12 14h9v-2h7v-2h7'
            }
            fill="none"
            stroke="#8058c7"
            strokeWidth="2"
          />
          <g
            className="hands"
            style={{ animationDuration: 310 + 39 * i + 'ms', animationDelay: -120 * i + 'ms' }}
          >
            <path fill="#bb92ff" d="M10 8h6v4h-6zM16 11h6v4h-6z" />
          </g>
          <path fill="#584b75" d="M2 12h20v3H2z" />
          <path fill="#30283f" d="M1 2h13v2h1v3h1v3h1v4H4v-2H3V9H2V6H1z" />
          <path fill="#a39bb9" d="M0 1h13v3h1v3h1v3h1v3H3v-3H2V7H1V4H0z" />
          <path fill="#ded7ef" d="M0 1h13v1H0zM7 6h3v3H7zM4 13h18v1H4z" />
        </svg>
      ))}
    </div>
  )
}
