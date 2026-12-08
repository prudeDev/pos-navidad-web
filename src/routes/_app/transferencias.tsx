import { cx } from '@/lib/cx'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useDeviceList } from '@/api/generated/device-controller/device-controller'
import type { PendingTransfer } from '@/api/generated/model'
import { useReportPaymentMethods } from '@/api/generated/report-controller/report-controller'
import { getSalePendingTransfersQueryKey, useSaleConfirm, useSalePendingTransfers, useSaleReject } from '@/api/generated/sale-controller/sale-controller'
import { errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { useCan } from '@/auth/useSession'
import { Page } from '@/components/Page'
import { BigAmount, Button, Field, inputClass, Modal, Notice, Skeleton, StatCard, Tag } from '@/components/ui'
import { ago, businessDay, clock } from '@/lib/dates'
import { dec, money } from '@/lib/money'

export const Route = createFileRoute('/_app/transferencias')({
  beforeLoad: () => {
    if (!session.can('PAYMENTS_CONFIRM_TRANSFER')) throw redirect({ to: '/' })
  },
  component: TransfersPage,
})

type Outcome = { folio: string; amount?: string; confirmed: boolean; at: number }

function TransfersPage() {
  const queryClient = useQueryClient()
  const transfers = useSalePendingTransfers({ query: { refetchInterval: 15_000 } })
  const manage = useCan('DEVICES_MANAGE')
  const closeCash = useCan('CASH_CLOSE')
  const canReports = useCan('REPORTS_VIEW')
  const devices = useDeviceList({ query: { enabled: manage || closeCash } })
  const today = businessDay()
  const methods = useReportPaymentMethods({ from: today, to: today }, { query: { enabled: canReports, refetchInterval: 30_000 } })
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [resolved, setResolved] = useState<Outcome[]>([])
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const confirm = useSaleConfirm()
  const reject = useSaleReject()

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  // La más antigua primero: es el cliente que lleva más tiempo esperando.
  const list = [...(transfers.data ?? [])].sort((a, b) => String(a.paidAt).localeCompare(String(b.paidAt)))
  const selected = list.find((t) => t.paymentId === pickedId) ?? list[0]
  const device = (id?: string) => devices.data?.find((d) => d.id === id)
  const sum = list.reduce((a, t) => a.plus(dec(t.amount)), dec(0))
  const prefixes = [...new Set(list.map((t) => device(t.deviceId)?.folioPrefix).filter(Boolean))]
  const oldest = list[0] ? waited(list[0].paidAt, now) : '—'
  const resolvedToday = (status: string) =>
    (methods.data ?? []).filter((r) => r.method === 'TRANSFER' && r.status === status).reduce((a, r) => a + Number(r.payments ?? 0), 0)

  const done = async (t: PendingTransfer, confirmed: boolean) => {
    const at = Date.now()
    setNow(at)
    setResolved((r) => [{ folio: t.folio ?? '', amount: t.amount, confirmed, at }, ...r])
    setPickedId(null)
    setRejecting(false)
    setReason('')
    await queryClient.invalidateQueries({ queryKey: getSalePendingTransfersQueryKey() })
  }

  const busy = confirm.isPending || reject.isPending
  const error = confirm.error ?? reject.error
  const last = resolved[0]

  return (
    <Page
      title="Transferencias"
      subtitle="Cada una es un cliente esperando su mercancía. Las más antiguas van primero."
      actions={
        <span className={cx('inline-flex h-9 items-center rounded-full px-4 text-[12.5px] font-bold', list.length ? 'bg-amber-soft text-amber-ink' : 'bg-pine-wash text-pine-dark')}>
          {list.length ? `${plural(list.length, 'pendiente', 'pendientes')} · ${money(sum.toFixed(2))}` : 'Sin pendientes'}
        </span>
      }
    >
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <StatCard hero label="Por confirmar" value={sum.toFixed(2)} note="No entra al cajón hasta que llegue" />
        <StatCard
          label="En la cola"
          value={list.length}
          money={false}
          note={prefixes.length === 1 ? `Todas del celular ${prefixes[0]}` : prefixes.length ? `De los celulares ${prefixes.join(', ')}` : 'Nadie esperando'}
        />
        <StatCard label="Espera más larga" value={oldest} money={false} tone={list.length ? 'amber' : undefined} note="Desde que se cobró" />
        {canReports && (
          <StatCard
            label="Resueltas hoy"
            value={resolvedToday('CONFIRMED') + resolvedToday('REJECTED')}
            money={false}
            note={`${plural(resolvedToday('CONFIRMED'), 'confirmada', 'confirmadas')} · ${plural(resolvedToday('REJECTED'), 'rechazada', 'rechazadas')}`}
          />
        )}
      </div>

      {last && now - last.at < 60_000 && (
        <Notice tone={last.confirmed ? 'ok' : 'warn'}>
          {last.confirmed
            ? `Confirmaste la transferencia de ${last.folio}. La app del vendedor imprime el ticket y avisa que puede entregar.`
            : `Rechazaste la transferencia de ${last.folio}. La venta queda con saldo por cobrar y aparece en la bandeja de revisión.`}
        </Notice>
      )}

      {transfers.isPending ? (
        <Skeleton className="h-72 rounded-3xl" />
      ) : transfers.error ? (
        <Notice>{errorMessage(transfers.error)}</Notice>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[1fr_1.5fr_1fr]">
          <section className="flex flex-col gap-2.5 rounded-3xl bg-white p-[18px]">
            <h2 className="m-0 text-[15px] font-bold">Cola</h2>
            {list.length === 0 ? (
              <p className="m-0 rounded-2xl bg-frame p-4 text-[13px] text-muted">Cuando un vendedor cobre con transferencia, aparecerá aquí. Esta lista se actualiza sola.</p>
            ) : (
              <ul aria-label="Transferencias pendientes" className="m-0 flex list-none flex-col gap-2 p-0">
                {list.map((t) => {
                  const active = t.paymentId === selected?.paymentId
                  return (
                    <li key={t.paymentId}>
                      <button
                        type="button"
                        aria-current={active || undefined}
                        onClick={() => {
                          setPickedId(t.paymentId ?? null)
                          setRejecting(false)
                          confirm.reset()
                          reject.reset()
                        }}
                        className={cx(
                          'flex w-full cursor-pointer flex-col gap-0.5 rounded-2xl border-2 px-3 py-2.5 text-left',
                          active ? 'border-amber-ring bg-gold-soft/60' : 'border-transparent bg-frame hover:bg-soft',
                        )}
                      >
                        <span className="flex justify-between gap-2 text-[13px] font-bold">
                          <span>{t.folio}</span>
                          <span className="tabular">{money(t.amount)}</span>
                        </span>
                        <span className="flex justify-between gap-2 text-[11px]">
                          <span className="truncate text-muted">
                            {t.bankName || 'Banco sin indicar'} · {t.sellerName}
                          </span>
                          <span className="flex-none font-bold text-amber">{waited(t.paidAt, now)}</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {selected ? (
            <section aria-label={`Transferencia de ${selected.folio}`} className="card-deep flex flex-col gap-3 rounded-3xl p-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="m-0 text-[15px] font-bold">Venta {selected.folio}</h2>
                <span className="rounded-md bg-amber-soft px-2 py-0.5 text-[11px] font-bold text-amber-ink">Por confirmar</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[12px] text-white/70">Busca en tu app del banco un depósito de</span>
                <BigAmount value={selected.amount} className="text-[44px] leading-tight text-[#f6f0e2]" centsClass="" />
              </div>
              <dl className="m-0 grid grid-cols-3 gap-2">
                {[
                  ['Banco', selected.bankName || '—'],
                  ['Referencia', selected.reference || '—'],
                  ['Hora', clock(selected.paidAt)],
                ].map(([label, value]) => (
                  <div key={label} className="flex min-w-0 flex-col rounded-xl bg-white/10 px-3 py-2">
                    <dt className="text-[10.5px] text-white/60">{label}</dt>
                    <dd className="m-0 truncate text-[14px] font-bold">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="m-0 text-[12px] leading-relaxed text-white/75">
                Cobrada por {selected.sellerName}
                {device(selected.deviceId) ? ` en ${device(selected.deviceId)?.folioPrefix ?? device(selected.deviceId)?.deviceName}` : ''}. Mientras no la confirmes, el celular no imprime el ticket.
              </p>
              {!!error && <Notice>{errorMessage(error)}</Notice>}
              <div className="flex flex-wrap gap-2.5">
                <Button
                  variant="cream"
                  className="h-11 flex-[2_1_210px] px-4 text-[13px] whitespace-nowrap"
                  busy={confirm.isPending}
                  disabled={busy}
                  onClick={() => confirm.mutate({ id: selected.paymentId!, data: {} }, { onSuccess: () => done(selected, true) })}
                >
                  Confirmar: el dinero llegó
                </Button>
                <Button variant="danger" className="h-11 flex-[1_1_100px] px-4 text-[13px] whitespace-nowrap" disabled={busy} onClick={() => setRejecting(true)}>
                  No llegó
                </Button>
              </div>
            </section>
          ) : (
            <section className="card-deep flex min-h-[200px] flex-col items-start justify-center gap-1 rounded-3xl p-5">
              <h2 className="m-0 text-[15px] font-bold">No hay transferencias por confirmar</h2>
              <p className="m-0 text-[12.5px] text-white/75">Todo al día. Esta pantalla se actualiza sola.</p>
            </section>
          )}

          <section className="flex flex-col gap-2.5 rounded-3xl bg-white p-[18px]">
            <h2 className="m-0 text-[15px] font-bold">Resueltas aquí</h2>
            {resolved.length === 0 ? (
              <p className="m-0 flex min-h-[140px] items-center justify-center rounded-2xl border border-dashed border-line p-4 text-center text-[12px] text-muted">
                Aquí aparecen las que confirmes o rechaces.
              </p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {resolved.map((r) => (
                  <li key={`${r.folio}${r.at}`} className="flex items-center justify-between gap-2 rounded-xl bg-frame px-3 py-2 text-[12.5px]">
                    <span className="flex flex-col">
                      <span className="font-bold">{r.folio}</span>
                      <span className="text-[11px] text-muted">{clock(new Date(r.at).toISOString())}</span>
                    </span>
                    <span className="flex flex-col items-end">
                      <span className="tabular font-bold">{money(r.amount)}</span>
                      <Tag tone={r.confirmed ? 'ok' : 'bad'}>{r.confirmed ? 'Confirmada' : 'Rechazada'}</Tag>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      <Modal open={rejecting && !!selected} title={`Rechazar transferencia de ${selected?.folio ?? ''}`} onClose={() => setRejecting(false)}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (selected && reason.trim()) reject.mutate({ id: selected.paymentId!, data: { reason: reason.trim() } }, { onSuccess: () => done(selected, false) })
          }}
        >
          <p className="m-0 text-sm leading-relaxed text-ink-2">
            La venta queda con {money(selected?.amount)} por cobrar y pasa a la bandeja de revisión hasta que se cobre de otra forma o se cancele.
          </p>
          <Field label="Motivo" htmlFor="reject-reason" hint="Por ejemplo: no aparece en el banco después de 30 minutos.">
            <input id="reject-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} autoFocus />
          </Field>
          {!!reject.error && <Notice>{errorMessage(reject.error)}</Notice>}
          <Button type="submit" variant="danger" busy={reject.isPending} disabled={!reason.trim()}>
            Rechazar transferencia
          </Button>
        </form>
      </Modal>
    </Page>
  )
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

/** "10 min" o "2 h 5 min" desde que se cobró. */
function waited(iso: string | undefined, now: number) {
  return ago(iso, now).replace(/^hace /, '').replace('un momento', '< 1 min')
}
