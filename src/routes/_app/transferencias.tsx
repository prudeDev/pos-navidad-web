import { cx } from '@/lib/cx'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { useState } from 'react'
import { useDeviceList } from '@/api/generated/device-controller/device-controller'
import type { PendingTransfer } from '@/api/generated/model'
import { getSalePendingTransfersQueryKey, useSaleConfirm, useSalePendingTransfers, useSaleReject } from '@/api/generated/sale-controller/sale-controller'
import { errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { useCan } from '@/auth/useSession'
import { Page } from '@/components/Page'
import { BigAmount, Button, Card, Field, inputClass, Modal, Notice, Pill, Skeleton } from '@/components/ui'
import { ago, clock } from '@/lib/dates'
import { initialsOf } from '@/lib/labels'
import { money } from '@/lib/money'

export const Route = createFileRoute('/_app/transferencias')({
  beforeLoad: () => {
    if (!session.can('PAYMENTS_CONFIRM_TRANSFER')) throw redirect({ to: '/' })
  },
  component: TransfersPage,
})

type Outcome = { folio: string; confirmed: boolean }

function TransfersPage() {
  const queryClient = useQueryClient()
  const transfers = useSalePendingTransfers({ query: { refetchInterval: 15_000 } })
  const manage = useCan('DEVICES_MANAGE')
  const closeCash = useCan('CASH_CLOSE')
  const devices = useDeviceList({ query: { enabled: manage || closeCash } })
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const confirm = useSaleConfirm()
  const reject = useSaleReject()

  const list = transfers.data ?? []
  const selected = list.find((t) => t.paymentId === pickedId) ?? list[0]
  const deviceName = (id?: string) => devices.data?.find((d) => d.id === id)?.deviceName ?? 'Celular'

  const done = async (t: PendingTransfer, confirmed: boolean) => {
    setOutcome({ folio: t.folio ?? '', confirmed })
    setPickedId(null)
    setRejecting(false)
    setReason('')
    await queryClient.invalidateQueries({ queryKey: getSalePendingTransfersQueryKey() })
  }

  const busy = confirm.isPending || reject.isPending
  const error = confirm.error ?? reject.error

  return (
    <Page
      title={
        <>
          Transferencias <span className="font-normal text-[#6b736e]">por confirmar</span>
        </>
      }
      subtitle="Revisa en la app del banco que el dinero llegó antes de confirmar"
      actions={<span className="inline-flex h-11 items-center rounded-full bg-white px-[18px] text-sm font-bold">{list.length === 1 ? '1 pendiente' : `${list.length} pendientes`}</span>}
    >
      {outcome && (
        <Notice tone={outcome.confirmed ? 'ok' : 'warn'}>
          {outcome.confirmed
            ? `Confirmaste la transferencia de ${outcome.folio}. La app del vendedor imprime el ticket y avisa que puede entregar.`
            : `Rechazaste la transferencia de ${outcome.folio}. La venta queda con saldo por cobrar y aparece en la bandeja de revisión.`}
        </Notice>
      )}

      {transfers.isPending ? (
        <Skeleton className="h-72 rounded-3xl" />
      ) : transfers.error ? (
        <Notice>{errorMessage(transfers.error)}</Notice>
      ) : list.length === 0 ? (
        <Card className="flex flex-col items-start gap-1">
          <h2 className="m-0 text-base font-bold">No hay transferencias por confirmar</h2>
          <p className="m-0 text-sm text-muted">Cuando un vendedor cobre con transferencia, aparecerá aquí. Esta lista se actualiza sola.</p>
        </Card>
      ) : (
        <div className="flex flex-wrap items-start gap-5">
          <Card as="div" className="flex flex-[1_1_340px] flex-col gap-1.5 !p-2.5">
            <ul aria-label="Transferencias pendientes" className="m-0 flex list-none flex-col gap-1.5 p-0">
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
                      className={cx('flex min-h-[68px] w-full cursor-pointer items-center justify-between gap-3 rounded-[18px] px-3.5 py-3 text-left', active ? 'bg-[#eef3ef]' : 'bg-white hover:bg-frame')}
                    >
                      <span className="flex items-center gap-3">
                        <span className="flex size-10 flex-none items-center justify-center rounded-full bg-pine-wash text-xs font-extrabold text-pine-dark">{initialsOf(t.sellerName)}</span>
                        <span className="flex flex-col gap-0.5">
                          <span className="text-[15px] font-bold">{t.folio}</span>
                          <span className="text-xs text-muted">
                            {t.bankName || 'Banco sin indicar'} · {ago(t.paidAt)}
                          </span>
                        </span>
                      </span>
                      <span className="tabular text-base font-extrabold">{money(t.amount)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </Card>

          {selected && (
            <Card className="flex flex-[1_1_380px] flex-col gap-4" aria-label={`Transferencia de ${selected.folio}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="m-0 text-base font-bold">Venta {selected.folio}</h2>
                  <p className="m-0 text-[13px] text-muted">
                    Cobrada por {selected.sellerName} · {deviceName(selected.deviceId)}
                  </p>
                </div>
                <Pill tone="warn">Por confirmar</Pill>
              </div>
              <div className="flex flex-col gap-1 rounded-[18px] bg-pine p-[18px] text-white">
                <span className="text-[13px] font-semibold opacity-90">Importe a verificar</span>
                <BigAmount value={selected.amount} className="text-4xl" centsClass="font-medium opacity-80" />
              </div>
              <dl className="m-0 grid grid-cols-3 gap-2.5">
                {[
                  ['Banco', selected.bankName || '—'],
                  ['Referencia', selected.reference || '—'],
                  ['Hora', clock(selected.paidAt)],
                ].map(([label, value]) => (
                  <div key={label} className="flex min-w-0 flex-col gap-0.5 rounded-[18px] bg-frame px-3.5 py-3">
                    <dt className="text-xs text-muted">{label}</dt>
                    <dd className="m-0 truncate text-[15px] font-bold">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="m-0 text-sm leading-relaxed text-ink-2">Mientras no la confirmes, la app del vendedor no imprime el ticket ni entrega la mercancía.</p>
              {!!error && <Notice>{errorMessage(error)}</Notice>}
              <div className="flex flex-wrap gap-2.5">
                <Button
                  className="h-12 flex-[2_1_200px] text-[15px]"
                  busy={confirm.isPending}
                  disabled={busy}
                  onClick={() => confirm.mutate({ id: selected.paymentId!, data: {} }, { onSuccess: () => done(selected, true) })}
                >
                  Confirmar: el dinero llegó
                </Button>
                <Button variant="danger" className="h-12 flex-[1_1_120px] text-[15px]" disabled={busy} onClick={() => setRejecting(true)}>
                  Rechazar
                </Button>
              </div>
            </Card>
          )}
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
