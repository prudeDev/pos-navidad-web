import * as Sentry from '@sentry/react'
import { scrub, stripQuery } from './scrub'

/**
 * Errores del panel en Sentry (§17.10). Solo en builds de producción con `VITE_SENTRY_DSN`; el
 * usuario va solo por id (§17.6). Sin replays ni captura de pantallas: el panel muestra datos del negocio.
 */
const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined
export const monitoringEnabled = !!dsn && import.meta.env.PROD

export function initMonitoring() {
  if (!monitoringEnabled) return
  Sentry.init({
    dsn,
    release: import.meta.env.VITE_RELEASE as string | undefined,
    environment: (import.meta.env.VITE_SENTRY_ENVIRONMENT as string | undefined) ?? 'production',
    // Nada de usuario, cookies, encabezados, cuerpos ni parámetros de URL.
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    // Sin breadcrumbs de consola ni de clics (pueden llevar texto de la pantalla).
    integrations: (defaults) => defaults.filter((i) => i.name !== 'Breadcrumbs' && i.name !== 'Console').concat(Sentry.breadcrumbsIntegration({ dom: false })),
    beforeSend(event) {
      if (event.request) {
        event.request.data = undefined
        event.request.cookies = undefined
        event.request.headers = undefined
        event.request.query_string = undefined
        if (event.request.url) event.request.url = stripQuery(event.request.url)
      }
      if (event.user) event.user = { id: event.user.id }
      event.extra = scrub(event.extra)
      event.contexts = scrub(event.contexts)
      return event
    },
    beforeBreadcrumb(crumb) {
      for (const key of ['url', 'from', 'to'] as const) {
        const v = crumb.data?.[key]
        if (typeof v === 'string') crumb.data![key] = stripQuery(v)
      }
      crumb.data = scrub(crumb.data)
      return crumb
    },
  })
}

export function identify(userId: string | null | undefined) {
  if (monitoringEnabled) Sentry.setUser(userId ? { id: userId } : null)
}

/** Para createRoot de React 19: errores no capturados y los que atrapa un error boundary. */
export const rootErrorHandlers = monitoringEnabled
  ? { onUncaughtError: Sentry.reactErrorHandler(), onCaughtError: Sentry.reactErrorHandler(), onRecoverableError: Sentry.reactErrorHandler() }
  : {}
