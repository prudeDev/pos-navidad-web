import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import QRCode from 'qrcode'
import { useState } from 'react'
import type { VoucherView } from '@/api/generated/model'
import { useVoucherGet, useVoucherReissue } from '@/api/generated/voucher-controller/voucher-controller'
import { errorMessage } from '@/api/http'
import { useCan } from '@/auth/useSession'
import { Page } from '@/components/Page'
import { BigAmount, Button, Card, CardTitle, Modal, Notice, Skeleton, Status } from '@/components/ui'
import { cx } from '@/lib/cx'
import { businessDay, clock } from '@/lib/dates'
import { voucherMovements, voucherStatus } from '@/lib/labels'
import { dec, money } from '@/lib/money'

export const Route = createFileRoute('/_app/vales/$voucherId')({ component: VoucherDetailPage })

function VoucherDetailPage() {
  const { voucherId } = Route.useParams()
  const detail = useVoucherGet(voucherId)
  const canManage = useCan('VOUCHERS_MANAGE')
  const [reissuing, setReissuing] = useState(false)
  const v = detail.data?.voucher
  const movements = detail.data?.movements ?? []

  if (detail.isPending) return <Page title="Vale">{<Skeleton className="h-96 rounded-3xl" />}</Page>
  if (detail.error || !v) return <Page title="Vale">{<Notice>{errorMessage(detail.error)}</Notice>}</Page>

  const st = voucherStatus[v.status ?? ''] ?? { label: v.status, tone: 'neutral' as const }
  const usable = v.status === 'ACTIVE' || v.status === 'ON_HOLD'

  return (
    <Page
      title={
        <>
          Vale <span className="font-normal text-[#6b736e]">{v.folio}</span>
        </>
      }
      subtitle={`Emitido el ${v.issuedAt ? businessDay(new Date(v.issuedAt)) : '—'}${v.expiresAt ? ` · vence el ${businessDay(new Date(v.expiresAt))}` : ''}`}
      actions={
        <>
          <Link to="/vales" className="inline-flex h-11 items-center rounded-full bg-white px-5 text-sm font-bold text-ink hover:bg-soft">
            ← Vales
          </Link>
          {canManage && usable && <Button onClick={() => setReissuing(true)}>Reimprimir vale</Button>}
        </>
      }
    >
      {v.status === 'ON_HOLD' && <Notice tone="warn">El vale está retenido porque su devolución está en revisión. Se libera cuando un supervisor la resuelva.</Notice>}
      <div className="flex flex-wrap items-start gap-5">
        <Card className="flex flex-[2_1_300px] flex-col gap-3">
          <CardTitle title="Saldo" action={<Status tone={st.tone}>{st.label}</Status>} />
          <div className={cx('flex flex-col gap-1 rounded-[18px] p-[18px]', usable ? 'bg-pine text-white' : 'bg-frame text-ink')}>
            <span className="text-[13px] font-semibold opacity-90">Disponible</span>
            <BigAmount value={v.availableAmount} className="text-[32px]" centsClass="font-medium opacity-80" />
          </div>
          <p className="m-0 text-sm text-ink-2">
            De {money(v.initialAmount)} originales.{' '}
            {v.returnId && (
              <Link to="/devoluciones/$returnId" params={{ returnId: v.returnId }} className="font-bold text-pine underline-offset-2 hover:underline">
                Ver la devolución
              </Link>
            )}
          </p>
        </Card>
        <Card className="flex min-w-0 flex-[3_1_480px] flex-col gap-2.5">
          <CardTitle title="Movimientos" subtitle="Cada emisión, uso y restitución del saldo" />
          {movements.length === 0 ? (
            <p className="m-0 text-sm text-muted">Sin movimientos.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="py-2 pr-2 font-semibold">Fecha</th>
                    <th className="p-2 font-semibold">Movimiento</th>
                    <th className="p-2 text-right font-semibold">Importe</th>
                    <th className="py-2 pl-2 text-right font-semibold">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((m) => {
                    const kind = voucherMovements[m.movementType ?? ''] ?? { label: m.movementType, sign: 1, ref: null }
                    return (
                      <tr key={m.id} className="border-t border-[#eef0ee]">
                        <td className="tabular py-2.5 pr-2 whitespace-nowrap text-ink-2">
                          {businessDay(new Date(m.createdAt!))} {clock(m.createdAt)}
                        </td>
                        <td className="p-2">
                          <span className="flex flex-col">
                            <span className="font-semibold">{kind.label}</span>
                            {m.referenceId && kind.ref === 'sale' && (
                              <Link to="/ventas/$saleId" params={{ saleId: m.referenceId }} className="text-xs font-bold text-pine underline-offset-2 hover:underline">
                                Ver venta
                              </Link>
                            )}
                          </span>
                        </td>
                        <td className={cx('tabular p-2 text-right font-bold', kind.sign < 0 ? 'text-red-ink' : 'text-pine')}>
                          {kind.sign < 0 ? '−' : '+'}
                          {money(dec(m.amount).abs().toFixed(2))}
                        </td>
                        <td className="tabular py-2.5 pl-2 text-right text-ink-2">{money(m.balanceAfter)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
      <ReissueModal open={reissuing} voucher={v} onClose={() => setReissuing(false)} />
    </Page>
  )
}

function ReissueModal({ open, voucher, onClose }: { open: boolean; voucher: VoucherView; onClose: () => void }) {
  const queryClient = useQueryClient()
  const reissue = useVoucherReissue()
  const [qr, setQr] = useState<string | null>(null)

  const close = () => {
    setQr(null)
    reissue.reset()
    void queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).includes('/vouchers') })
    onClose()
  }

  const print = () => {
    if (!qr) return
    const w = window.open('', '_blank', 'width=420,height=640')
    if (!w) return
    const doc = w.document
    doc.title = `Vale ${voucher.folio}`
    const style = doc.createElement('style')
    style.textContent = 'body{font-family:system-ui,sans-serif;text-align:center;margin:24px}h1{font-size:20px;margin:0 0 4px}p{margin:4px 0}img{width:240px;height:240px}'
    doc.head.append(style)
    const items: [string, string][] = [
      ['h1', 'Vale de devolución'],
      ['p', voucher.folio ?? ''],
      ['p', `Saldo: ${money(voucher.availableAmount)}`],
      ['p', voucher.expiresAt ? `Vence el ${businessDay(new Date(voucher.expiresAt))}` : ''],
    ]
    for (const [tag, text] of items) {
      const el = doc.createElement(tag)
      el.textContent = text
      doc.body.append(el)
    }
    const img = doc.createElement('img')
    img.src = qr
    img.alt = 'Código QR del vale'
    doc.body.append(img)
    img.onload = () => w.print()
  }

  return (
    <Modal open={open} title={`Reimprimir ${voucher.folio}`} onClose={close}>
      {qr ? (
        <div className="flex flex-col items-center gap-3 text-center">
          <img src={qr} width={240} height={240} alt={`Código QR nuevo del vale ${voucher.folio}`} className="rounded-2xl" />
          <p className="m-0 text-sm text-ink-2">
            Saldo {money(voucher.availableAmount)}
            {voucher.expiresAt ? ` · vence el ${businessDay(new Date(voucher.expiresAt))}` : ''}
          </p>
          <Notice tone="warn">El QR anterior ya no sirve. Este código solo se muestra ahora: imprímelo antes de cerrar.</Notice>
          <div className="flex w-full gap-2">
            <Button variant="soft" className="flex-1" onClick={close}>
              Cerrar
            </Button>
            <Button className="flex-1" onClick={print}>
              Imprimir
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="m-0 text-sm leading-relaxed text-ink-2">
            Se genera un QR nuevo para este vale con el mismo saldo. <strong>El QR impreso anterior deja de servir</strong>, así que úsalo cuando el cliente perdió el suyo o se dañó.
          </p>
          {!!reissue.error && <Notice>{errorMessage(reissue.error)}</Notice>}
          <Button
            busy={reissue.isPending}
            onClick={() =>
              reissue.mutate(
                { id: voucher.id! },
                { onSuccess: (r) => void QRCode.toDataURL(r.token ?? '', { width: 240, margin: 1, errorCorrectionLevel: 'M' }).then(setQr) },
              )
            }
          >
            Generar QR nuevo
          </Button>
        </div>
      )}
    </Modal>
  )
}
