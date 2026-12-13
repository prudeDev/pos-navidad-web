import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, redirect } from '@tanstack/react-router'
import QRCode from 'qrcode'
import { useState } from 'react'
import { getDeviceListQueryKey, useDeviceBlock, useDeviceDelete, useDeviceEnrollmentCode, useDeviceList, useDeviceRecover, useDeviceRestore, useDeviceRetire } from '@/api/generated/device-controller/device-controller'
import type { DeviceView, EnrollmentCode } from '@/api/generated/model'
import { errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { useCan } from '@/auth/useSession'
import { DeviceRing } from '@/components/DeviceRing'
import { Page } from '@/components/Page'
import { Button, Card, Field, inputClass, Modal, Notice, Pill, Skeleton } from '@/components/ui'
import { ago, clock, shortDate } from '@/lib/dates'
import { deviceStatus, deviceTone } from '@/lib/labels'

export const Route = createFileRoute('/_app/dispositivos')({
  beforeLoad: () => {
    if (!session.can('DEVICES_MANAGE') && !session.can('CASH_CLOSE')) throw redirect({ to: '/' })
  },
  component: DevicesPage,
})

type Revoke = { device: DeviceView; kind: 'retire' | 'block' | 'recover' }

/** Viejos: los retirados y los eliminados. Se ocultan hasta pedir verlos. */
const isOld = (d: DeviceView) => d.status === 'RETIRED' || !!d.deletedAt

function DevicesPage() {
  const canManage = useCan('DEVICES_MANAGE')
  const devices = useDeviceList({ query: { refetchInterval: 20_000 } })
  const [enrolling, setEnrolling] = useState(false)
  const [revoke, setRevoke] = useState<Revoke | null>(null)
  const [deleting, setDeleting] = useState<DeviceView | null>(null)
  const [showOld, setShowOld] = useState(false)
  const all = devices.data ?? []
  const old = all.filter(isOld).length
  const shown = all.filter((d) => showOld || !isOld(d))

  return (
    <Page
      title="Dispositivos"
      subtitle="Celulares registrados para vender"
      actions={
        <>
          {old > 0 && (
            <Button variant="white" onClick={() => setShowOld((v) => !v)}>
              {showOld ? 'Ocultar dispositivos viejos' : `Ver dispositivos viejos (${old})`}
            </Button>
          )}
          {canManage && <Button onClick={() => setEnrolling(true)}>+ Registrar celular</Button>}
        </>
      }
    >
      {devices.isPending ? (
        <Skeleton className="h-64 rounded-3xl" />
      ) : devices.error ? (
        <Notice>{errorMessage(devices.error)}</Notice>
      ) : shown.length === 0 && all.length > 0 ? (
        <Card>
          <h2 className="m-0 text-base font-bold">No hay celulares en uso</h2>
          <p className="m-0 mt-1 text-sm text-muted">Los retirados y los eliminados están en “Ver dispositivos viejos”.</p>
        </Card>
      ) : shown.length === 0 ? (
        <Card>
          <h2 className="m-0 text-base font-bold">Aún no hay celulares registrados</h2>
          <p className="m-0 mt-1 text-sm text-muted">Registra cada celular de venta con un código QR de un solo uso. Cada uno recibe su prefijo de folio (A01, A02…).</p>
        </Card>
      ) : (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-5 p-0">
          {shown.map((d) => (
            <DeviceCard key={d.id} device={d} canManage={canManage} onRevoke={(kind) => setRevoke({ device: d, kind })} onDelete={() => setDeleting(d)} />
          ))}
        </ul>
      )}
      <EnrollModal open={enrolling} onClose={() => setEnrolling(false)} />
      <RevokeModal action={revoke} onClose={() => setRevoke(null)} />
      <DeleteModal device={deleting} onClose={() => setDeleting(null)} />
    </Page>
  )
}

function DeviceCard({ device: d, canManage, onRevoke, onDelete }: { device: DeviceView; canManage: boolean; onRevoke: (kind: Revoke['kind']) => void; onDelete: () => void }) {
  const queryClient = useQueryClient()
  const restore = useDeviceRestore()
  const status = deviceStatus[d.status ?? ''] ?? { label: d.status, tone: 'neutral' as const }
  const tone = deviceTone(d)
  const skew = d.lastClockSkewSeconds ?? 0
  return (
    <li>
      <Card className="flex h-full flex-col gap-3.5">
        <div className="flex items-start gap-3">
          <ul className="m-0 list-none p-0" aria-hidden="true">
            <DeviceRing device={d} size={46} />
          </ul>
          <div className="flex min-w-0 flex-1 flex-col">
            <h2 className="m-0 truncate text-base font-bold">{d.deviceName}</h2>
            <span className="text-[13px] text-muted">{d.status === 'ACTIVE' ? tone.label : status.label}</span>
          </div>
          <Pill tone={d.deletedAt ? 'neutral' : status.tone}>{d.deletedAt ? 'Eliminado' : status.label}</Pill>
        </div>
        <dl className="m-0 grid grid-cols-2 gap-2 text-sm">
          <Info label="Señal de vida" value={ago(d.lastHeartbeatAt)} />
          <Info label="Última sincronización" value={ago(d.lastSyncAt)} />
          <Info label="Sin enviar" value={String(d.reportedPendingCount ?? 0)} warn={(d.reportedPendingCount ?? 0) > 0} />
          <Info label="Reloj" value={Math.abs(skew) < 60 ? 'Correcto' : `${skew > 0 ? 'Adelantado' : 'Atrasado'} ${Math.round(Math.abs(skew) / 60)} min`} warn={Math.abs(skew) >= 60} />
          <Info label="App" value={`${d.platform === 'IOS' ? 'iOS' : 'Android'} · ${d.appVersion ?? '—'}`} />
          <Info label="Registrado" value={d.enrolledAt ? shortDate(d.enrolledAt) : '—'} />
        </dl>
        {d.revokeReason && (
          <p className="m-0 text-xs text-muted">
            {status.label} {d.revokedAt ? `el ${shortDate(d.revokedAt)} a las ${clock(d.revokedAt)}` : ''}: {d.revokeReason}
          </p>
        )}
        {d.deletedAt && (
          <p className="m-0 text-xs text-muted">
            Eliminado el {shortDate(d.deletedAt)} a las {clock(d.deletedAt)}. Sus ventas se conservan.
          </p>
        )}
        {!!restore.error && <Notice>{errorMessage(restore.error)}</Notice>}
        {canManage && d.deletedAt && (
          <div className="mt-auto flex flex-wrap gap-2">
            <Button
              variant="soft"
              className="h-10"
              busy={restore.isPending}
              onClick={() => restore.mutate({ id: d.id! }, { onSuccess: () => queryClient.invalidateQueries({ queryKey: getDeviceListQueryKey() }) })}
            >
              Restaurar
            </Button>
          </div>
        )}
        {canManage && !d.deletedAt && (
          <div className="mt-auto flex flex-wrap gap-2">
            {d.status === 'ACTIVE' && (
              <Button variant="soft" className="h-10" onClick={() => onRevoke('retire')}>
                Retirar
              </Button>
            )}
            {(d.status === 'ACTIVE' || d.status === 'RETIRING') && (
              <Button variant="danger" className="h-10" onClick={() => onRevoke('block')}>
                Bloquear por pérdida
              </Button>
            )}
            {d.status === 'BLOCKED' && (
              <Button variant="soft" className="h-10" onClick={() => onRevoke('recover')}>
                Apareció: recuperar ventas
              </Button>
            )}
            {(d.status === 'BLOCKED' || d.status === 'RETIRED') && (
              <Button variant="white" className="h-10" onClick={onDelete}>
                Eliminar
              </Button>
            )}
          </div>
        )}
      </Card>
    </li>
  )
}

function Info({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex flex-col rounded-2xl bg-frame px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={warn ? 'm-0 font-bold text-amber-ink' : 'm-0 font-bold'}>{value}</dd>
    </div>
  )
}

function EnrollModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const enroll = useDeviceEnrollmentCode()
  const [name, setName] = useState('')
  const [code, setCode] = useState<EnrollmentCode | null>(null)
  const [qr, setQr] = useState<string | null>(null)

  const received = (c: EnrollmentCode) => {
    setCode(c)
    if (c.code) QRCode.toDataURL(c.code, { width: 260, margin: 1, errorCorrectionLevel: 'M' }).then(setQr, () => setQr(null))
  }

  const close = () => {
    setName('')
    setCode(null)
    setQr(null)
    enroll.reset()
    void queryClient.invalidateQueries({ queryKey: getDeviceListQueryKey() })
    onClose()
  }

  return (
    <Modal open={open} title="Registrar celular" onClose={close}>
      {code ? (
        <div className="flex flex-col items-center gap-3 text-center">
          <p className="m-0 text-sm text-ink-2">
            En la app de <strong>{code.deviceName}</strong>, elige “Registrar este celular” y escanea el código.
          </p>
          {qr ? <img src={qr} width={260} height={260} alt={`Código QR de registro: ${code.code}`} className="rounded-2xl" /> : <Skeleton className="size-[260px]" />}
          <p className="m-0 text-xs text-muted">Si no se puede escanear, escribe el código:</p>
          <code className="rounded-xl bg-frame px-4 py-2 text-lg font-extrabold tracking-widest">{code.code}</code>
          <p className="m-0 text-xs text-muted">Sirve una sola vez y vence a las {clock(code.expiresAt)}.</p>
          <Button onClick={close} className="w-full">
            Listo
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) enroll.mutate({ data: { deviceName: name.trim() } }, { onSuccess: received })
          }}
        >
          <Field label="Nombre del celular" htmlFor="d-name" hint="Cómo lo reconocerán en la tienda, por ejemplo “Mostrador 3”.">
            <input id="d-name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} autoFocus />
          </Field>
          {!!enroll.error && <Notice>{errorMessage(enroll.error)}</Notice>}
          <Button type="submit" busy={enroll.isPending} disabled={!name.trim()}>
            Generar código QR
          </Button>
        </form>
      )}
    </Modal>
  )
}

const revokeCopy = {
  retire: {
    title: 'Retirar',
    text: 'El celular deja de vender y nadie puede iniciar sesión en él, pero todavía puede enviar las ventas que tenga pendientes. Úsalo cuando el celular ya no se va a usar.',
    button: 'Retirar celular',
  },
  block: {
    title: 'Bloquear',
    text: 'Se cierran todas sus sesiones al instante y ya no puede enviar nada. Úsalo si se perdió o lo robaron. Sus ventas pendientes quedan en la bandeja de revisión.',
    button: 'Bloquear celular',
  },
  recover: {
    title: 'Recuperar',
    text: 'El celular apareció: pasa a retiro ordenado para que envíe las ventas que tenía guardadas. No vuelve a vender.',
    button: 'Recuperar ventas',
  },
} as const

function RevokeModal({ action, onClose }: { action: Revoke | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const retire = useDeviceRetire()
  const block = useDeviceBlock()
  const recover = useDeviceRecover()
  const [reason, setReason] = useState('')
  const mutation = action?.kind === 'block' ? block : action?.kind === 'recover' ? recover : retire
  const copy = revokeCopy[action?.kind ?? 'retire']
  const close = () => {
    setReason('')
    retire.reset()
    block.reset()
    recover.reset()
    onClose()
  }
  return (
    <Modal open={!!action} title={`${copy.title} ${action?.device.deviceName ?? ''}`} onClose={close}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!action || !reason.trim()) return
          mutation.mutate(
            { id: action.device.id!, data: { reason: reason.trim() } },
            {
              onSuccess: async () => {
                await queryClient.invalidateQueries({ queryKey: getDeviceListQueryKey() })
                close()
              },
            },
          )
        }}
      >
        <p className="m-0 text-sm leading-relaxed text-ink-2">{copy.text}</p>
        <Field label="Motivo" htmlFor="rv-reason">
          <input id="rv-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} autoFocus />
        </Field>
        {!!mutation.error && <Notice>{errorMessage(mutation.error)}</Notice>}
        <Button type="submit" variant={action?.kind === 'block' ? 'danger' : 'dark'} busy={mutation.isPending} disabled={!reason.trim()}>
          {copy.button}
        </Button>
      </form>
    </Modal>
  )
}

function DeleteModal({ device, onClose }: { device: DeviceView | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const remove = useDeviceDelete()
  const close = () => {
    remove.reset()
    onClose()
  }
  return (
    <Modal open={!!device} title={`Eliminar ${device?.deviceName ?? ''}`} onClose={close}>
      <div className="flex flex-col gap-4">
        <p className="m-0 text-sm leading-relaxed text-ink-2">
          Deja de aparecer en la lista. Sus ventas, folios y movimientos se conservan, y lo puedes ver o restaurar en “Ver dispositivos viejos”.
        </p>
        {!!remove.error && <Notice>{errorMessage(remove.error)}</Notice>}
        <Button
          variant="danger"
          busy={remove.isPending}
          onClick={() =>
            device &&
            remove.mutate(
              { id: device.id! },
              {
                onSuccess: async () => {
                  await queryClient.invalidateQueries({ queryKey: getDeviceListQueryKey() })
                  close()
                },
              },
            )
          }
        >
          Eliminar celular
        </Button>
      </div>
    </Modal>
  )
}
