import type { UserProfile } from '@/api/generated/model'

/**
 * Sesión del panel (§17.3). El access token vive solo en memoria: no va a localStorage ni a
 * cookies legibles. El refresh token lo guarda el navegador en una cookie HttpOnly que
 * JavaScript no puede leer; al recargar la página la sesión se recupera con ella.
 */
type State = { token: string | null; user: UserProfile | null; expiresAt: number }

type SessionResponse = { accessToken: string; accessTokenExpiresAt: string; user: UserProfile }

let state: State = { token: null, user: null, expiresAt: 0 }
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

function accept(r: SessionResponse) {
  set({ token: r.accessToken, user: r.user, expiresAt: Date.parse(r.accessTokenExpiresAt) })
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
    accept(body as SessionResponse)
    return null
  },

  /** Renueva con la cookie; varias llamadas a la vez comparten una sola petición. */
  refresh(): Promise<boolean> {
    refreshing ??= post('refresh')
      .then(async (response) => {
        if (!response.ok) {
          set({ token: null, user: null, expiresAt: 0 })
          return false
        }
        accept((await response.json()) as SessionResponse)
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
    set({ token: null, user: null, expiresAt: 0 })
  },

  expire() {
    if (state.token) set({ token: null, user: null, expiresAt: 0 })
  },

  can(permission: string) {
    return state.user?.permissions?.includes(permission) ?? false
  },
}
