import type { ReactNode } from 'react'

/** Encabezado de cada vista (título, subtítulo y acciones a la derecha) y su contenido debajo. */
export function Page({ title, subtitle, actions, children }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h1 className="m-0 text-[28px] leading-tight font-extrabold tracking-tight sm:text-[32px]">{title}</h1>
          {subtitle && <p className="m-0 text-[13px] text-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </>
  )
}
