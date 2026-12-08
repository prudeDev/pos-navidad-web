import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { session } from '@/auth/session'
import { Icon, type IconName } from './icons'
import { cx } from '@/lib/cx'

type RailItem = { label: string; icon: IconName; to?: '/' | '/revision' | '/dispositivos' | '/catalogo' | '/devoluciones' | '/vales' | '/inventario' | '/compras' | '/usuarios' | '/reportes' | '/configuracion'; match?: RegExp }

const rail: RailItem[][] = [
  [
    { label: 'Operación', icon: 'grid', to: '/', match: /^\/($|caja|transferencias|ventas)/ },
    { label: 'Devoluciones', icon: 'undo', to: '/devoluciones', match: /^\/devoluciones/ },
    { label: 'Vales', icon: 'ticket', to: '/vales', match: /^\/vales/ },
  ],
  [
    { label: 'Catálogo', icon: 'box', to: '/catalogo', match: /^\/catalogo/ },
    { label: 'Inventario', icon: 'layers', to: '/inventario', match: /^\/inventario/ },
    { label: 'Compras', icon: 'truck', to: '/compras', match: /^\/compras/ },
    { label: 'Revisión', icon: 'alert', to: '/revision', match: /^\/revision/ },
    { label: 'Dispositivos', icon: 'phone', to: '/dispositivos', match: /^\/dispositivos/ },
    { label: 'Reportes', icon: 'chart', to: '/reportes', match: /^\/reportes/ },
  ],
  [
    { label: 'Usuarios y roles', icon: 'users', to: '/usuarios', match: /^\/usuarios/ },
    { label: 'Configuración', icon: 'gear', to: '/configuracion', match: /^\/configuracion/ },
  ],
]

const railButton = 'flex size-12 items-center justify-center rounded-full'

/**
 * Título grande, acciones a la derecha y, debajo, la barra de módulos junto al contenido.
 * En escritorio la barra se queda fija al bajar por la página; en celular se desliza de lado sin barra de scroll.
 */
export function Page({ title, subtitle, actions, children }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4 md:pl-[88px]">
        <div className="flex flex-col gap-1">
          <h1 className="m-0 text-3xl font-semibold tracking-tight sm:text-[40px]">{title}</h1>
          {subtitle && <p className="m-0 text-sm text-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>

      <div className="flex flex-col gap-6 md:flex-row md:items-start">
        <nav aria-label="Módulos" className="flex gap-4 overflow-x-auto [scrollbar-width:none] md:sticky md:top-6 md:max-h-[calc(100dvh-3rem)] md:w-16 md:flex-none md:flex-col md:overflow-x-visible md:overflow-y-auto">
          {rail.map((group, i) => (
            <div key={i} className="flex gap-1.5 rounded-[32px] bg-white p-2 md:flex-col">
              {group.map((item) =>
                item.to ? (
                  <Link
                    key={item.label}
                    to={item.to}
                    aria-label={item.label}
                    title={item.label}
                    aria-current={item.match?.test(pathname) ? 'page' : undefined}
                    className={cx(railButton, item.match?.test(pathname) ? 'bg-pine text-white' : 'text-ink-2 hover:bg-soft')}
                  >
                    <Icon name={item.icon} />
                  </Link>
                ) : (
                  <span key={item.label} role="img" aria-label={`${item.label} (disponible pronto)`} title={`${item.label} · disponible pronto`} className={cx(railButton, 'text-ink-2 opacity-40')}>
                    <Icon name={item.icon} />
                  </span>
                ),
              )}
              {i === rail.length - 1 && (
                <button
                  type="button"
                  aria-label="Cerrar sesión"
                  title="Cerrar sesión"
                  onClick={async () => {
                    await session.logout()
                    await navigate({ to: '/login' })
                  }}
                  className={cx(railButton, 'cursor-pointer text-ink-2 hover:bg-soft')}
                >
                  <Icon name="logout" />
                </button>
              )}
            </div>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col gap-5">{children}</div>
      </div>
    </>
  )
}
