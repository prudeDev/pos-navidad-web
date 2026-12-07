import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, Outlet, redirect, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useSettingsList } from '@/api/generated/settings-controller/settings-controller'
import { useReviewSummary } from '@/api/generated/review-controller/review-controller'
import { useSalePendingTransfers } from '@/api/generated/sale-controller/sale-controller'
import { session } from '@/auth/session'
import { useIdleLock } from '@/auth/useIdleLock'
import { useCan, useSession } from '@/auth/useSession'
import { identify } from '@/lib/monitoring'
import { Icon } from '@/components/icons'
import { LockScreen } from '@/components/LockScreen'

export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ location }) => {
    if (session.accessToken() || (await session.refresh())) return
    throw redirect({ to: '/login', search: { redirect: location.href } })
  },
  component: AppLayout,
})

const tabClass = 'inline-flex h-[38px] items-center gap-2 rounded-full px-4 text-sm font-semibold text-ink hover:bg-soft'

function AppLayout() {
  const { user, locked } = useSession()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const canTransfers = useCan('PAYMENTS_CONFIRM_TRANSFER')
  const transfers = useSalePendingTransfers({ query: { enabled: canTransfers, refetchInterval: 30_000 } })
  const resolveReviews = useCan('REVIEWS_RESOLVE')
  const viewReports = useCan('REPORTS_VIEW')
  const canAuthorize = useCan('AUTHORIZE')
  const reviews = useReviewSummary({ query: { enabled: resolveReviews || viewReports, refetchInterval: 60_000 } })
  const pending = transfers.data?.length ?? 0
  const openReviews = Object.values(reviews.data ?? {}).reduce((a, b) => a + Number(b), 0)

  // Si la sesión expira en otra pestaña o se revoca, regresa al inicio de sesión.
  useEffect(() => {
    if (user) return
    // Bloqueado o sin sesión, no debe quedar nada del negocio en memoria.
    queryClient.clear()
    if (!locked) void navigate({ to: '/login' })
  }, [user, locked, navigate, queryClient])

  // Bloqueo por inactividad con el tiempo de la configuración (20 min por omisión).
  const settings = useSettingsList({ query: { enabled: !!user, staleTime: 5 * 60_000 } })
  const lockMinutes = Number((settings.data as Record<string, unknown> | undefined)?.app_lock_minutes ?? 20)
  useIdleLock(lockMinutes, !!user)
  useEffect(() => identify(user?.id), [user?.id])

  const initials = (user?.fullName ?? user?.username ?? '?')
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  // Bloqueado: se desmonta la página (sin datos en pantalla) y la URL se conserva para volver ahí.
  // Sin sesión no se pinta nada mientras se va al inicio de sesión, para no pedir datos sin token.
  if (!user) return locked ? <LockScreen locked={locked} /> : null

  return (
    <div className="min-h-screen p-3 sm:p-6">
      <div className="mx-auto flex max-w-[1360px] flex-col gap-6 rounded-[32px] bg-frame px-4 pt-5 pb-8 sm:px-7">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-full bg-pine text-white">
              <Icon name="tree" size={18} strokeWidth={2.2} />
            </span>
            <span className="text-lg font-extrabold text-pine">POS Navidad</span>
          </Link>

          <nav aria-label="Operación" className="flex flex-wrap gap-1 rounded-full bg-white p-[5px]">
            <Link to="/" activeOptions={{ exact: true }} className={tabClass} activeProps={{ className: 'bg-[#eef0ee] font-bold' }}>
              Tablero
            </Link>
            <Link to="/ventas" className={tabClass} activeProps={{ className: 'bg-[#eef0ee] font-bold' }}>
              Ventas
            </Link>
            <Link to="/caja" className={tabClass} activeProps={{ className: 'bg-[#eef0ee] font-bold' }}>
              Caja y cortes
            </Link>
            {canTransfers && (
              <Link to="/transferencias" className={tabClass} activeProps={{ className: 'bg-[#eef0ee] font-bold' }}>
                Transferencias
                {pending > 0 && (
                  <span className="min-w-5 rounded-full bg-amber-soft px-1.5 text-center text-xs font-bold text-amber-ink">
                    <span className="sr-only">, pendientes: </span>
                    {pending}
                  </span>
                )}
              </Link>
            )}
            {(canAuthorize || viewReports) && (
              <Link to="/autorizaciones" className={tabClass} activeProps={{ className: 'bg-[#eef0ee] font-bold' }}>
                Autorizaciones
              </Link>
            )}
          </nav>

          <div className="flex items-center gap-2.5">
            {resolveReviews || viewReports ? (
              <Link
                to="/revision"
                className="relative flex size-11 items-center justify-center rounded-full bg-white hover:bg-soft"
                aria-label={openReviews ? `Revisión: ${openReviews} pendientes` : 'Revisión: sin pendientes'}
                title={openReviews ? `${openReviews} en la bandeja de revisión` : 'Bandeja de revisión al día'}
              >
                <Icon name="bell" size={18} />
                {openReviews > 0 && <span className="absolute top-2.5 right-[11px] size-2 rounded-full bg-[#d9480f]" />}
              </Link>
            ) : null}
            <Link
              to="/cuenta"
              className="flex size-11 items-center justify-center rounded-full bg-[#cfe6d8] text-sm font-extrabold text-pine-dark hover:ring-2 hover:ring-pine/30"
              title={`${user?.fullName ?? user?.username} · Mi cuenta`}
              aria-label={`Mi cuenta (${user?.fullName ?? user?.username})`}
            >
              {initials}
            </Link>
          </div>
        </header>
        <Outlet />
      </div>
    </div>
  )
}
