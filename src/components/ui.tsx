import { Link } from '@tanstack/react-router'
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { moneyParts, type Amount } from '@/lib/money'
import { Icon } from './icons'


export function Card({ children, className, as: Tag = 'section', ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div'; 'aria-label'?: string }) {
  return (
    <Tag className={cx('rounded-3xl bg-white p-[18px]', className)} {...rest}>
      {children}
    </Tag>
  )
}

export function CardTitle({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="m-0 text-base font-bold">{title}</h2>
        {subtitle && <p className="m-0 text-[13px] text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

/** Cifra grande con los centavos en gris, como en el diseño. */
export function BigAmount({ value, className, centsClass = 'font-medium text-faint' }: { value: Amount; className?: string; centsClass?: string }) {
  const [whole, cents] = moneyParts(value)
  return (
    <span className={cx('tabular font-extrabold tracking-tight', className)}>
      {whole}
      <span className={centsClass}>{cents}</span>
    </span>
  )
}

type Variant = 'primary' | 'dark' | 'soft' | 'white' | 'danger' | 'outline' | 'cream'
const variants: Record<Variant, string> = {
  primary: 'bg-pine text-white hover:bg-pine-dark',
  dark: 'bg-pine-deep text-white hover:bg-black',
  soft: 'bg-soft text-ink hover:bg-line',
  white: 'bg-white text-ink hover:bg-soft',
  danger: 'bg-red text-white hover:bg-red-ink',
  outline: 'border border-pine bg-transparent text-pine hover:bg-pine-wash',
  cream: 'bg-frame text-pine-deep hover:bg-white',
}

export function Button({ variant = 'primary', className, busy, children, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cx(
        'inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-55',
        variants[variant],
        className,
      )}
    >
      {busy ? 'Un momento…' : children}
    </button>
  )
}

type Tone = 'ok' | 'warn' | 'bad' | 'neutral' | 'solid'
const tones: Record<Tone, string> = {
  ok: 'bg-pine-soft text-pine-dark',
  warn: 'bg-amber-soft text-amber-ink',
  bad: 'bg-red-soft text-red-ink',
  neutral: 'bg-soft text-ink-2',
  solid: 'bg-pine text-white',
}

export function Pill({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold', tones[tone])}>{children}</span>
}

const dots: Record<Exclude<Tone, 'solid'>, string> = { ok: 'bg-pine', warn: 'bg-amber', bad: 'bg-red', neutral: 'bg-faint' }

/** Estado con punto de color y texto: el color nunca es la única señal. */
export function Status({ tone, children }: { tone: Exclude<Tone, 'solid'>; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-semibold">
      <span className={cx('size-[7px] rounded-full', dots[tone])} />
      {children}
    </span>
  )
}

export function CornerLink({ label, href }: { label: string; href: string }) {
  return (
    <a href={href} aria-label={label} className="flex size-9 items-center justify-center rounded-full border border-line text-ink hover:bg-soft">
      <Icon name="arrow" size={16} />
    </a>
  )
}

export function Notice({ tone = 'bad', children }: { tone?: 'bad' | 'warn' | 'ok'; children: ReactNode }) {
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={cx('rounded-2xl px-4 py-3 text-sm leading-relaxed', tones[tone])}>
      {children}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('animate-pulse rounded-2xl bg-soft', className)} />
}

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[13px] font-bold text-ink-2">
        {label}
      </label>
      {children}
      {hint && !error && <span className="text-xs text-muted">{hint}</span>}
      {error && <span className="text-xs font-semibold text-red-ink">{error}</span>}
    </div>
  )
}

export const inputClass =
  'h-12 w-full rounded-full border border-line bg-white px-[18px] text-base text-ink placeholder:text-faint focus:border-pine focus:outline-none'

export const selectClass = `${inputClass} h-11 cursor-pointer`

/** Ventana modal con <dialog>: atrapa el foco y se cierra con Esc. */
export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="modal-title"
      className="m-auto w-[min(480px,calc(100vw-32px))] rounded-3xl border-none bg-white p-6 text-ink shadow-2xl backdrop:bg-ink/40"
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 id="modal-title" className="m-0 text-lg font-bold">
          {title}
        </h2>
        <button type="button" onClick={onClose} aria-label="Cerrar" className="flex size-9 cursor-pointer items-center justify-center rounded-full hover:bg-soft">
          <Icon name="close" size={18} />
        </button>
      </div>
      {open && children}
    </dialog>
  )
}

type StatTo = '/' | '/ventas' | '/transferencias' | '/caja' | '/reportes' | '/devoluciones' | '/vales'

/**
 * Tarjeta de cifra clave de la fila superior de cada vista. La primera va en verde (hero), las demás en
 * blanco; el monto en ámbar marca dinero que aún no está confirmado.
 */
export function StatCard({
  label,
  value,
  money: isMoney = true,
  note,
  hero,
  tone,
  to,
  linkLabel,
}: {
  label: string
  value: Amount | number
  money?: boolean
  note?: ReactNode
  hero?: boolean
  tone?: 'amber'
  to?: StatTo
  linkLabel?: string
}) {
  return (
    <section className={cx('flex min-w-0 flex-col gap-1.5 rounded-3xl p-[18px]', hero ? 'card-hero' : 'bg-white')}>
      <div className="flex items-start justify-between gap-2">
        <h2 className={cx('m-0 text-[13px] font-semibold', hero ? 'text-white/90' : 'text-ink-2')}>{label}</h2>
        {to && (
          <Link
            to={to}
            aria-label={linkLabel ?? label}
            className={cx('flex size-7 flex-none items-center justify-center rounded-full', hero ? 'bg-white text-pine-deep' : 'border border-ink/70 text-ink hover:bg-soft')}
          >
            <Icon name="arrow" size={14} />
          </Link>
        )}
      </div>
      {isMoney ? (
        <BigAmount
          value={value as Amount}
          className={cx('text-[32px] leading-none', tone === 'amber' && 'text-amber')}
          centsClass={cx('text-[18px] font-semibold', hero ? 'text-white/70' : tone === 'amber' ? 'text-amber/70' : 'text-faint')}
        />
      ) : (
        <span className={cx('tabular text-[32px] leading-none font-extrabold tracking-tight', tone === 'amber' && 'text-amber')}>{value}</span>
      )}
      {note && <span className={cx('text-[11.5px] leading-snug', hero ? 'text-white/80' : 'text-muted')}>{note}</span>}
    </section>
  )
}

/** Etiqueta de estado compacta (Completada, Por confirmar…), siempre con texto. */
export function Tag({ tone, children }: { tone: Exclude<Tone, 'solid'>; children: ReactNode }) {
  return <span className={cx('inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold whitespace-nowrap', tones[tone])}>{children}</span>
}
