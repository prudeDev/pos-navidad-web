import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, Outlet, redirect, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useSettingsList } from '@/api/generated/settings-controller/settings-controller'
import { useReviewSummary } from '@/api/generated/review-controller/review-controller'
import { useSalePendingTransfers } from '@/api/generated/sale-controller/sale-controller'
import { useDeviceList } from '@/api/generated/device-controller/device-controller'
import { usePurchaseList } from '@/api/generated/purchase-controller/purchase-controller'
import { session } from '@/auth/session'
import { useIdleLock } from '@/auth/useIdleLock'
import { useCan, useSession } from '@/auth/useSession'
import { identify } from '@/lib/monitoring'
import { Icon } from '@/components/icons'
import { LockScreen } from '@/components/LockScreen'
import { FolioSearch, Sidebar, type MenuEntry } from '@/components/Shell'

export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ location }) => {
    if (session.accessToken() || (await session.refresh())) return
    throw redirect({ to: '/login', search: { redirect: location.href } })
  },
  component: AppLayout,
})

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
  const canPurchases = useCan('PURCHASES_MANAGE')
  const drafts = usePurchaseList({ status: 'DRAFT', size: 1 }, { query: { enabled: canPurchases, refetchInterval: 60_000 } })
  const draftCount = Number(drafts.data?.totalElements ?? 0)
  const canDevices = useCan('DEVICES_MANAGE')
  const devices = useDeviceList({ query: { enabled: canDevices, refetchInterval: 60_000 } })
  const silentDevices = (devices.data ?? []).filter((d) => d.status === 'ACTIVE' && d.health === 'RED').length
  const [drawer, setDrawer] = useState(false)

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

  const menu: MenuEntry[] = [
    { label: 'Tablero', icon: 'grid', to: '/', match: /^\/$/ },
    {
      label: 'Ventas',
      icon: 'receipt',
      to: '/ventas',
      match: /^\/(ventas|transferencias|devoluciones|vales)/,
      badge: pending,
      children: [
        { label: 'Lista de ventas', to: '/ventas', match: /^\/ventas/ },
        { label: 'Transferencias', to: '/transferencias', match: /^\/transferencias/, badge: pending, hidden: !canTransfers },
        { label: 'Devoluciones', to: '/devoluciones', match: /^\/devoluciones/ },
        { label: 'Vales', to: '/vales', match: /^\/vales/ },
      ],
    },
    {
      label: 'Caja',
      icon: 'wallet',
      to: '/caja',
      match: /^\/(caja|autorizaciones|revision)/,
      badge: openReviews,
      children: [
        { label: 'Caja y corte', to: '/caja', match: /^\/caja/ },
        { label: 'Autorizaciones', to: '/autorizaciones', match: /^\/autorizaciones/, hidden: !(canAuthorize || viewReports) },
        { label: 'Revisión', to: '/revision', match: /^\/revision/, badge: openReviews, hidden: !(resolveReviews || viewReports) },
      ],
    },
    {
      label: 'Mercancía',
      icon: 'box',
      to: '/catalogo',
      match: /^\/(catalogo|inventario|compras)/,
      badge: draftCount,
      badgeTone: 'pine',
      children: [
        { label: 'Catálogo', to: '/catalogo', match: /^\/catalogo/ },
        { label: 'Inventario', to: '/inventario', match: /^\/inventario/ },
        { label: 'Compras', to: '/compras', match: /^\/compras/, badge: draftCount },
      ],
    },
    { label: 'Reportes', icon: 'chart', to: '/reportes', match: /^\/reportes/ },
    {
      label: 'Administración',
      icon: 'users',
      to: '/usuarios',
      match: /^\/(usuarios|dispositivos|configuracion)/,
      badge: silentDevices,
      children: [
        { label: 'Usuarios y roles', to: '/usuarios', match: /^\/usuarios/ },
        { label: 'Dispositivos', to: '/dispositivos', match: /^\/dispositivos/, badge: silentDevices },
        { label: 'Configuración', to: '/configuracion', match: /^\/configuracion/ },
      ],
    },
  ]

  return (
    <div className="min-h-screen p-2 sm:p-4">
      <div className="mx-auto flex max-w-[1440px] gap-3">
        <aside className="sticky top-4 hidden h-[calc(100dvh-2rem)] w-[216px] flex-none lg:block">
          <div className="h-full overflow-y-auto rounded-3xl [scrollbar-width:none]">
            <Sidebar menu={menu} />
          </div>
        </aside>

        {drawer && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menú">
            <button type="button" aria-label="Cerrar menú" className="absolute inset-0 cursor-pointer bg-ink/40" onClick={() => setDrawer(false)} />
            <div className="absolute inset-y-2 left-2 w-[240px] overflow-y-auto rounded-3xl">
              <Sidebar menu={menu} onNavigate={() => setDrawer(false)} />
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <header className="flex items-center justify-between gap-3 rounded-3xl bg-frame px-3 py-2.5 sm:px-4">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <button type="button" aria-label="Abrir menú" onClick={() => setDrawer(true)} className="flex size-10 flex-none cursor-pointer items-center justify-center rounded-full bg-white lg:hidden">
                <Icon name="menu" size={18} />
              </button>
              <FolioSearch />
            </div>
            <div className="flex flex-none items-center gap-3">
              {resolveReviews || viewReports ? (
                <Link
                  to="/revision"
                  className="relative flex size-10 items-center justify-center rounded-full bg-white hover:bg-soft"
                  aria-label={openReviews ? `Revisión: ${openReviews} pendientes` : 'Revisión: sin pendientes'}
                  title={openReviews ? `${openReviews} en la bandeja de revisión` : 'Bandeja de revisión al día'}
                >
                  <Icon name="bell" size={17} />
                  {openReviews > 0 && <span className="absolute top-2 right-2.5 size-2 rounded-full bg-red" />}
                </Link>
              ) : null}
              <Link to="/cuenta" className="flex items-center gap-2.5 rounded-full hover:opacity-85" title="Mi cuenta" aria-label={`Mi cuenta (${user.fullName ?? user.username})`}>
                <span className="flex size-10 items-center justify-center rounded-full bg-gold text-sm font-extrabold text-ink">{initials}</span>
                <span className="hidden flex-col leading-tight sm:flex">
                  <span className="text-[13px] font-bold">{user.fullName ?? user.username}</span>
                  <span className="text-[11px] text-muted">
                    {user.username} · {user.permissions?.length ?? 0} permisos
                  </span>
                </span>
              </Link>
            </div>
          </header>
          <main className="flex min-h-[calc(100dvh-7rem)] flex-col gap-5 rounded-3xl bg-frame px-4 pt-5 pb-8 sm:px-6">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  )
}
