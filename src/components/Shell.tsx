import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { session } from '@/auth/session'
import { cx } from '@/lib/cx'
import { Icon, type IconName } from './icons'

type To =
  | '/'
  | '/ventas'
  | '/transferencias'
  | '/devoluciones'
  | '/vales'
  | '/caja'
  | '/autorizaciones'
  | '/revision'
  | '/catalogo'
  | '/inventario'
  | '/compras'
  | '/reportes'
  | '/usuarios'
  | '/dispositivos'
  | '/configuracion'

export type MenuLeaf = { label: string; to: To; match: RegExp; badge?: number; hidden?: boolean }
export type MenuEntry = MenuLeaf & { icon: IconName; badgeTone?: 'red' | 'pine'; children?: MenuLeaf[] }

const visible = (items: MenuLeaf[] | undefined) => (items ?? []).filter((i) => !i.hidden)

/** Menú lateral: secciones con submenús desplegables; la sección de la página actual se abre sola. */
export function Sidebar({ menu, onNavigate }: { menu: MenuEntry[]; onNavigate?: () => void }) {
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const [open, setOpen] = useState<Record<string, boolean>>({})

  return (
    <div className="flex h-full flex-col gap-4 rounded-3xl bg-frame px-3 py-5">
      <Link to="/" onClick={onNavigate} className="flex items-center gap-2.5 px-2">
        <span className="flex size-9 items-center justify-center rounded-full border-2 border-pine text-pine">
          <Icon name="tree" size={17} strokeWidth={2.2} />
        </span>
        <span className="text-[17px] font-extrabold text-ink">POS Navidad</span>
      </Link>

      <nav aria-label="Menú" className="flex flex-1 flex-col gap-0.5">
        <span className="px-2 pb-1 text-[10px] font-bold tracking-wider text-faint uppercase">Menú</span>
        {menu
          .filter((e) => !e.hidden)
          .map((entry) => {
            const children = visible(entry.children)
            const active = entry.match.test(pathname)
            const expanded = children.length > 0 && (open[entry.label] ?? active)
            const badge = expanded ? 0 : (entry.badge ?? 0)
            const row = cx(
              'relative flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-[13.5px] text-ink-2 hover:bg-white/70',
              active && 'font-bold text-ink',
              active && !children.length && 'bg-white shadow-sm',
            )
            const content = (
              <>
                {active && <span aria-hidden="true" className="absolute top-1.5 -left-3 h-7 w-1 rounded-r-full bg-pine" />}
                <Icon name={entry.icon} size={17} />
                <span className="flex-1 text-left">{entry.label}</span>
                {badge > 0 && <Badge tone={entry.badgeTone ?? 'red'}>{badge}</Badge>}
                {children.length > 0 && <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={15} className="text-faint" />}
              </>
            )
            return (
              <div key={entry.label}>
                {children.length ? (
                  <button type="button" aria-expanded={expanded} onClick={() => setOpen((o) => ({ ...o, [entry.label]: !expanded }))} className={row}>
                    {content}
                  </button>
                ) : (
                  <Link to={entry.to} onClick={onNavigate} aria-current={active ? 'page' : undefined} className={row}>
                    {content}
                  </Link>
                )}
                {expanded && (
                  <ul className="my-1 ml-[19px] flex list-none flex-col gap-0.5 border-l border-line p-0 pl-2.5">
                    {children.map((c) => {
                      const on = c.match.test(pathname)
                      return (
                        <li key={c.label}>
                          <Link
                            to={c.to}
                            onClick={onNavigate}
                            aria-current={on ? 'page' : undefined}
                            className={cx('flex h-9 items-center justify-between gap-2 rounded-xl px-2.5 text-[13px] text-ink-2 hover:bg-white/70', on && 'bg-white font-bold text-ink shadow-sm')}
                          >
                            {c.label}
                            {(c.badge ?? 0) > 0 && <Badge tone="red">{c.badge}</Badge>}
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            )
          })}
      </nav>

      <div className="flex flex-col gap-0.5 border-t border-line pt-3">
        <Link to="/cuenta" onClick={onNavigate} className="flex h-10 items-center gap-2.5 rounded-xl px-2.5 text-[13.5px] text-ink-2 hover:bg-white/70" activeProps={{ className: 'bg-white font-bold text-ink' }}>
          <Icon name="user" size={17} />
          Mi cuenta
        </Link>
        <button
          type="button"
          onClick={async () => {
            await session.logout()
            await navigate({ to: '/login' })
          }}
          className="flex h-10 cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-[13.5px] text-ink-2 hover:bg-white/70"
        >
          <Icon name="login" size={17} />
          Cerrar sesión
        </button>
      </div>
    </div>
  )
}

function Badge({ tone, children }: { tone: 'red' | 'pine'; children: ReactNode }) {
  return (
    <span className={cx('min-w-6 rounded-md px-1.5 text-center text-[11px] leading-[18px] font-bold text-white', tone === 'red' ? 'bg-red' : 'bg-pine')}>
      <span className="sr-only">, pendientes: </span>
      {children}
    </span>
  )
}

/** Busca un folio y abre la lista que lo tiene: venta (V), devolución (D) o vale (Q). */
export function FolioSearch() {
  const navigate = useNavigate()
  const ref = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState('')

  // La tecla / lleva al buscador desde cualquier parte, salvo cuando se escribe en otro campo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (e.key !== '/' || target.closest('input, textarea, select, [contenteditable="true"]')) return
      e.preventDefault()
      ref.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <form
      role="search"
      className="relative w-full max-w-[300px]"
      onSubmit={(e) => {
        e.preventDefault()
        const folio = value.trim().toUpperCase()
        if (!folio) return
        const kind = /-([VDQ])\d*$/.exec(folio)?.[1] ?? 'V'
        const to = kind === 'D' ? '/devoluciones' : kind === 'Q' ? '/vales' : '/ventas'
        void navigate({ to, search: { folio } })
        setValue('')
        ref.current?.blur()
      }}
    >
      <Icon name="search" size={15} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-faint" />
      <input
        ref={ref}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label="Buscar folio de venta, vale o devolución"
        placeholder="Buscar folio de venta, vale o devolución"
        className="h-10 w-full rounded-full border border-line bg-white pr-10 pl-9 text-[13px] text-ink placeholder:text-faint focus:border-pine focus:outline-none"
      />
      <kbd aria-hidden="true" className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md bg-soft px-1.5 text-[11px] font-bold text-muted">
        /
      </kbd>
    </form>
  )
}
