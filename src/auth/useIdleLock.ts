import { useEffect } from 'react'
import { session } from './session'

const ACTIVITY_KEY = 'pos-navidad:last-activity'
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const

/**
 * Bloquea el panel tras `minutes` sin actividad (§17.3). La actividad se comparte entre pestañas
 * con localStorage, así que usar una mantiene viva la otra; al bloquearse una, la sesión avisa a las demás.
 */
export function useIdleLock(minutes: number, enabled: boolean) {
  useEffect(() => {
    if (!enabled || !(minutes > 0)) return
    const limit = minutes * 60_000
    let last = Date.now()
    let lastWrite = 0

    const touch = () => {
      last = Date.now()
      // Escribir en cada movimiento del ratón sería excesivo: basta con una vez cada 5 s.
      if (last - lastWrite > 5_000) {
        lastWrite = last
        try {
          localStorage.setItem(ACTIVITY_KEY, String(last))
        } catch {
          // Navegación privada sin almacenamiento: cada pestaña cuenta su propia actividad.
        }
      }
    }
    const shared = () => {
      const other = Number(localStorage.getItem(ACTIVITY_KEY) ?? 0)
      return Math.max(last, Number.isFinite(other) ? other : 0)
    }
    const check = () => {
      if (session.user() && Date.now() - shared() >= limit) void session.lock()
    }
    touch()
    EVENTS.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    // Al volver a la pestaña (o despertar la computadora) se revisa de inmediato.
    const onVisible = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onVisible)
    const timer = setInterval(check, 5_000)
    return () => {
      EVENTS.forEach((e) => window.removeEventListener(e, touch))
      document.removeEventListener('visibilitychange', onVisible)
      clearInterval(timer)
    }
  }, [minutes, enabled])
}
