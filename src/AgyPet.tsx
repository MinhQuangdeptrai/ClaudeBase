import { useEffect, useState } from 'react'
import type { Chat } from './state'
import idle from './assets/agy-pet/idle.svg'
import working from './assets/agy-pet/working.svg'
import done from './assets/agy-pet/done.svg'
import error from './assets/agy-pet/error.svg'
import './agy-pet.css'

const frames = { idle, working, done, error }
type Frame = keyof typeof frames
type Prefs = { enabled: boolean; skin: '' | 'minimal-orb'; size: number; animate: boolean }
const defaults: Prefs = { enabled: true, skin: '', size: 52, animate: true }
const key = 'agy-pet.preferences'
export function useAgyPetPrefs() {
  const [value, set] = useState<Prefs>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || '{}')
      return {
        enabled: saved.enabled !== false,
        skin: saved.skin === 'minimal-orb' ? saved.skin : '',
        size: typeof saved.size === 'number' ? Math.min(84, Math.max(36, saved.size)) : defaults.size,
        animate: saved.animate !== false,
      }
    } catch {
      return defaults
    }
  })
  function change(next: Prefs) {
    set(next)
    localStorage.setItem(key, JSON.stringify(next))
  }
  return { value, change }
}

export function AgyPet({
  chat,
  prefs,
  motion,
  board,
}: {
  chat: Chat
  prefs: Prefs
  motion: boolean
  board: () => void
}) {
  const enabled = prefs.enabled && !!prefs.skin
  const [expired, expire] = useState(false)
  const phase = chat.agyPermission ? 'approval' : chat.status
  useEffect(() => {
    expire(false)
    if (!enabled || !prefs.animate || !motion || (phase !== 'done' && phase !== 'failed')) return
    const timer = setTimeout(() => expire(true), 2200)
    return () => clearTimeout(timer)
  }, [phase, enabled, motion, prefs.animate])

  if (!enabled) return null
  // Minimal Orb has one image per state. The approval and cancelled states have no dedicated art.
  const frame: Frame =
    !prefs.animate || !motion
      ? 'idle'
      : phase === 'running' && chat.turn
        ? 'working'
        : !expired && phase === 'done'
          ? 'done'
          : !expired && phase === 'failed'
            ? 'error'
            : 'idle'
  const label =
    phase === 'approval'
      ? 'Waiting for Antigravity approval'
      : phase === 'running' && chat.turn
        ? 'Antigravity working'
        : phase === 'done'
          ? 'Antigravity request completed'
          : phase === 'failed'
            ? 'Antigravity request failed'
            : phase === 'stopped'
              ? 'Antigravity request cancelled'
              : 'AgyPet'
  return (
    <div className="agy-pet" title={label}>
      <button onClick={board} aria-label="AgyPet · Open Swarm Board">
        <img alt="" width={prefs.size} height={prefs.size} src={frames[frame]} draggable={false} />
      </button>
    </div>
  )
}

export function AgyPetSettings({ prefs: { value, change } }: { prefs: ReturnType<typeof useAgyPetPrefs> }) {
  const [preview, setPreview] = useState<Frame>('idle')
  return (
    <div className="agy-pet-settings">
      <button
        className="row"
        role="switch"
        aria-checked={value.enabled}
        onClick={() => change({ ...value, enabled: !value.enabled })}
      >
        Show AgyPet <i />
      </button>
      <label>
        Skin
        <select
          aria-label="AgyPet skin"
          value={value.skin}
          onChange={(e) => change({ ...value, skin: e.target.value === 'minimal-orb' ? 'minimal-orb' : '' })}
        >
          <option value="">Choose a skin</option>
          <option value="minimal-orb">Minimal Orb</option>
        </select>
      </label>
      <div className="agy-pet-note">Classic Skin is unavailable from the AgyPet repository.</div>
      <label>
        Mascot size <output>{value.size} px</output>
        <input
          type="range"
          aria-label="Mascot size"
          min={36}
          max={84}
          value={value.size}
          onChange={(e) => change({ ...value, size: e.target.valueAsNumber })}
        />
      </label>
      <button
        className="row"
        role="switch"
        aria-checked={value.animate}
        onClick={() => change({ ...value, animate: !value.animate })}
      >
        Animate AgyPet <i />
      </button>
      <div className="agy-pet-preview">
        <img alt="Minimal Orb preview" width={value.size} height={value.size} src={frames[preview]} />
        <label>
          Preview state
          <select value={preview} onChange={(e) => setPreview(e.target.value as Frame)}>
            <option value="idle">Idle</option>
            <option value="working">Working</option>
            <option value="done">Completed</option>
            <option value="error">Error</option>
          </select>
        </label>
      </div>
      <button
        className="row"
        onClick={() => {
          change(defaults)
          setPreview('idle')
        }}
      >
        Restore AgyPet defaults
      </button>
    </div>
  )
}
