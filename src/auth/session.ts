import type { UserProfile } from '@/api/generated/model'

/**
 * Sesión del panel (§17.3). El access token vive solo en memoria: no va a localStorage ni a
 * cookies legibles. El refresh token lo guarda el navegador en una cookie HttpOnly que
 * JavaScript no puede leer; al recargar la página la sesión se recupera con ella.
 */
/** Pantalla bloqueada por inactividad: se recuerda quién estaba para pedirle solo su contraseña. */
export type Locked = { username: string; fullName: string }

type State = { token: string | null; user: UserProfile | null; expiresAt: number; locked: Locked | null }

type SessionResponse = { accessToken: string; accessTokenExpiresAt: string; user: UserProfile }

const LOCK_LOGOUT_DELAY_MS = 1_500

/** Avisa a las demás pestañas del panel cuando una se bloquea o se desbloquea. */
const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('pos-navidad:session')

let state: State = { token: null, user: null, expiresAt: 0, locked: null }
let refreshing: Promise<boolean> | null = null
let renewTimer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function set(next: State) {
  state = next
  clearTimeout(renewTimer)
  if (next.token) {
    // Renueva un minuto antes de que expire el access token de 15 minutos.
    const wait = Math.max(next.expiresAt - Date.now() - 60_000, 5_000)
    renewTimer = setTimeout(() => void session.refresh(), wait)
  }
  listeners.forEach((l) => l())
}

/**
 * El vencimiento viene en hora del servidor; se pasa a hora de esta computadora con la cabecera
 * Date de la respuesta, para que un reloj local adelantado o atrasado no desacomode la renovación.
 */
function accept(r: SessionResponse, response: Response) {
  const serverNow = Date.parse(response.headers.get('Date') ?? '')
  const ttl = Date.parse(r.accessTokenExpiresAt) - (Number.isNaN(serverNow) ? Date.now() : serverNow)
  set({ token: r.accessToken, user: r.user, expiresAt: Date.now() + ttl, locked: null })
}

/**
 * Renovar gira la cookie, y el servidor toma como robo que se use dos veces la misma: revoca toda
 * la sesión. Con varias pestañas que renuevan a la vez (p. ej. al despertar la computadora), el
 * candado del navegador las pone en fila para que cada una mande la cookie ya girada.
 */
function oneTabAtATime<T>(task: () => Promise<T>): Promise<T> {
  return typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('pos-navidad:refresh', task) : task()
}

async function post(path: string, body?: unknown): Promise<Response> {
  return fetch(`/api/v1/auth/${path}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
}

export const session = {
  accessToken: () => state.token,
  user: () => state.user,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  snapshot: () => state,

  /** Devuelve el error del API (Problem Details) si el inicio de sesión falla. */
  async login(username: string, password: string): Promise<Record<string, unknown> | null> {
    const response = await post('login', { username, password })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) return body
    accept(body as SessionResponse, response)
    return null
  },

  /** Renueva con la cookie; varias llamadas a la vez comparten una sola petición. */
  refresh(): Promise<boolean> {
    refreshing ??= oneTabAtATime(() => post('refresh'))
      .then(async (response) => {
        if (!response.ok) {
          set({ ...state, token: null, user: null, expiresAt: 0 })
          return false
        }
        const body = (await response.json()) as SessionResponse
        // Si se bloqueó mientras la renovación iba en camino, no debe abrirse sin contraseña.
        if (state.locked) return false
        accept(body, response)
        return true
      })
      .catch(() => false)
      .finally(() => {
        refreshing = null
      })
    return refreshing
  },

  async logout() {
    await post('logout').catch(() => undefined)
    set({ token: null, user: null, expiresAt: 0, locked: null })
  },

  /**
   * Bloquea por inactividad (§17.3): cierra la sesión en el servidor y olvida el token, pero
   * recuerda al usuario para que vuelva a entrar con su contraseña sin perder la pantalla.
   * `notifyServer` es falso cuando el bloqueo llega de otra pestaña que ya cerró la sesión.
   */
  async lock(notifyServer = true) {
    const user = state.user
    if (!user || state.locked) return
    const locked = { username: user.username ?? '', fullName: user.fullName ?? user.username ?? '' }
    set({ token: null, user: null, expiresAt: 0, locked })
    if (!notifyServer) return
    tabs?.postMessage('lock')
    // Se espera a que las demás pestañas reciban el aviso y se bloqueen: si el servidor cerrara la
    // sesión antes, una petición suya en curso recibiría 401 y las mandaría al inicio de sesión.
    await new Promise((resolve) => setTimeout(resolve, LOCK_LOGOUT_DELAY_MS))
    // Si alguien desbloqueó en ese lapso, la cookie ya es de la sesión nueva: no se cierra.
    if (state.locked) await post('logout').catch(() => undefined)
  },

  /** Desbloquea con la contraseña de quien estaba; las demás pestañas se desbloquean solas. */
  async unlock(password: string): Promise<Record<string, unknown> | null> {
    const locked = state.locked
    if (!locked) return null
    const failure = await session.login(locked.username, password)
    if (!failure) tabs?.postMessage('unlock')
    return failure
  },

  /** Deja el bloqueo para que entre otra persona desde la pantalla de inicio de sesión. */
  clearLock() {
    if (state.locked) set({ ...state, locked: null })
  },

  locked: () => state.locked,

  expire() {
    if (state.token) set({ token: null, user: null, expiresAt: 0, locked: state.locked })
  },

  can(permission: string) {
    return state.user?.permissions?.includes(permission) ?? false
  },
}

/**
 * Otra pestaña se desbloqueó: la cookie ya es de una sesión nueva. Se toma solo si es del mismo
 * usuario que estaba aquí; si entró otra persona, esta pestaña sigue pidiendo contraseña.
 */
async function resumeFromOtherTab() {
  const locked = state.locked
  if (!locked) return
  const response = await oneTabAtATime(() => post('refresh')).catch(() => null)
  if (!response?.ok) return
  const body = (await response.json()) as SessionResponse
  if (state.locked && body.user.username === locked.username) accept(body, response)
}

if (tabs) {
  tabs.onmessage = (e) => {
    if (e.data === 'lock') void session.lock(false)
    if (e.data === 'unlock') void resumeFromOtherTab()
  }
}
