import { useEffect, useState } from 'react'
export const measurements = { startup: 0, format: 0, switchMs: 0, cache: 0, bytes: 0 }
export function usePressure() {
  const [low, set] = useState(false)
  const [upgrade, show] = useState(false)
  useEffect(() => {
    let calm = 0,
      heavy = 0
    const sample = async () => {
      const mode = localStorage.getItem('profile')
      if (mode === 'Performance') {
        set(true)
        return
      }
      if (document.hidden) return
      const m = await window.base.diagnostics()
      if (m.free < 1100 || m.cpu > (mode === 'Visual' ? 45 : 20) || m.memory > 1350) {
        calm = 0
        if (++heavy >= 2) set(true)
      } else {
        heavy = 0
        if (++calm >= 3) set(false)
      }
    }
    const change = () => {
      heavy = 0
      calm = 3
      void sample()
    }
    const check = () => show(localStorage.getItem('update.available') === 'yes')
    check()
    if (localStorage.getItem('profile') === 'Performance') set(true)
    const timer = setInterval(sample, 6500)
    window.addEventListener('profile', change)
    window.addEventListener('version', check)
    return () => {
      clearInterval(timer)
      window.removeEventListener('profile', change)
      window.removeEventListener('version', check)
    }
  }, [])
  return { low, upgrade }
}
