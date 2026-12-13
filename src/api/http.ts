import { session } from '@/auth/session'

/**
 * Error del API en formato Problem Details (RFC 9457). `code` es estable (por ejemplo
 * `DEVICES_PENDING` o `TOO_MANY_ATTEMPTS`) y `detail` ya viene en español para mostrarse.
 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly body: Record<string, unknown>

  constructor(status: number, body: Record<string, unknown>) {
    const detail = typeof body.detail === 'string' ? body.detail : undefined
    super(detail ?? `Error ${status}`)
    this.status = status
    this.code = typeof body.code === 'string' ? body.code : `HTTP_${status}`
    this.body = body
  }
}

async function send(url: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers)
  const token = session.accessToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  // Un FormData (foto, Excel) lleva su propio Content-Type con el separador de partes.
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  return fetch(url, { ...init, headers, credentials: 'same-origin' })
}

/**
 * Cliente que usa el código generado por Orval. Agrega el access token (que solo vive en
 * memoria) y, si expiró, lo renueva una vez con la cookie del refresh y repite la petición.
 */
export async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  let response = await send(url, init)
  if (response.status === 401 && session.accessToken() && !url.includes('/auth/')) {
    if (await session.refresh()) response = await send(url, init)
  }
  if (response.status === 401) session.expire()

  const text = response.status === 204 ? '' : await response.text()
  const body: unknown = text ? JSON.parse(text) : undefined
  if (!response.ok) throw new ApiError(response.status, (body ?? {}) as Record<string, unknown>)
  return body as T
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof TypeError) return 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.'
  return 'Ocurrió un error inesperado.'
}

/**
 * Descarga un archivo del API (por ejemplo, un reporte en Excel) con la sesión actual y lo guarda
 * con el nombre que manda el servidor en Content-Disposition.
 */
export async function downloadFile(url: string, fallbackName: string): Promise<void> {
  let response = await send(url, {})
  if (response.status === 401 && session.accessToken()) {
    if (await session.refresh()) response = await send(url, {})
  }
  if (response.status === 401) session.expire()
  if (!response.ok) {
    const text = await response.text()
    throw new ApiError(response.status, text ? (JSON.parse(text) as Record<string, unknown>) : {})
  }
  const disposition = response.headers.get('Content-Disposition') ?? ''
  const name = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1] ?? fallbackName
  const href = URL.createObjectURL(await response.blob())
  const a = document.createElement('a')
  a.href = href
  a.download = decodeURIComponent(name)
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 10_000)
}
