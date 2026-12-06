import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { session } from './session'

const user = { id: 'u1', username: 'ana', fullName: 'Ana Torres', permissions: ['REPORTS_VIEW'] }

function reply(status: number, body: unknown = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', Date: new Date().toUTCString() } })
}

const ok = () => reply(200, { accessToken: 't1', accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(), user })

describe('bloqueo por inactividad', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(async () => {
    vi.useFakeTimers()
    fetchMock = vi.fn(async () => ok())
    vi.stubGlobal('fetch', fetchMock)
    await session.login('ana', 'x')
  })

  afterEach(async () => {
    await session.logout()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('olvida el token y recuerda a quién pedirle la contraseña', async () => {
    const locking = session.lock()
    expect(session.accessToken()).toBeNull()
    expect(session.user()).toBeNull()
    expect(session.locked()).toEqual({ username: 'ana', fullName: 'Ana Torres' })
    // La sesión del servidor se cierra después, para dar tiempo a que las demás pestañas se bloqueen.
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).not.toContain('/api/v1/auth/logout')
    await vi.advanceTimersByTimeAsync(1_500)
    await locking
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toContain('/api/v1/auth/logout')
  })

  it('una renovación que llega ya bloqueado no abre la sesión', async () => {
    let answer: (r: Response) => void = () => undefined
    fetchMock.mockImplementationOnce(() => new Promise<Response>((r) => (answer = r)))
    const refreshing = session.refresh()
    await vi.advanceTimersByTimeAsync(0)
    void session.lock()
    answer(ok())
    expect(await refreshing).toBe(false)
    expect(session.user()).toBeNull()
    expect(session.locked()?.username).toBe('ana')
  })

  it('desbloquea solo con la contraseña de quien estaba', async () => {
    void session.lock()
    fetchMock.mockImplementationOnce(async () => reply(401, { detail: 'Usuario o contraseña incorrectos.' }))
    expect(await session.unlock('mala')).toMatchObject({ detail: 'Usuario o contraseña incorrectos.' })
    expect(session.locked()?.username).toBe('ana')

    expect(await session.unlock('buena')).toBeNull()
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit]
    expect(url).toBe('/api/v1/auth/login')
    expect(JSON.parse(String(init.body))).toEqual({ username: 'ana', password: 'buena' })
    expect(session.locked()).toBeNull()
    expect(session.user()?.username).toBe('ana')
  })

  it('una renovación fallida conserva el bloqueo', async () => {
    void session.lock()
    fetchMock.mockImplementationOnce(async () => reply(401))
    expect(await session.refresh()).toBe(false)
    expect(session.locked()?.username).toBe('ana')
  })
})
