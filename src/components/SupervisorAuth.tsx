import { useState, type ReactNode } from 'react'
import { authorizationApprove } from '@/api/generated/authorization-controller/authorization-controller'
import type { ApproveRequestRequestType } from '@/api/generated/model'
import { ApiError, errorMessage } from '@/api/http'
import { Button, Field, inputClass, Modal, Notice } from './ui'

type Props = {
  open: boolean
  title: string
  description: ReactNode
  requestType: ApproveRequestRequestType
  entityType: string
  entityId: string
  amount?: string
  confirmLabel: string
  danger?: boolean
  /** Campos propios de la acción (por ejemplo, cómo resolver); se muestran antes del PIN. */
  extra?: ReactNode
  /** Si los campos propios están completos. */
  extraReady?: boolean
  onClose: () => void
  /** Recibe la autorización ya aprobada y el motivo; debe ejecutar la acción. */
  onAuthorized: (authorizationId: string, reason: string) => Promise<unknown>
}

/**
 * Autorización presencial (§5.5): un supervisor escribe su usuario y PIN. Nadie puede
 * autorizar su propia solicitud, así que en el panel también se necesita a otra persona.
 */
export function SupervisorAuth({ open, title, description, requestType, entityType, entityId, amount, confirmLabel, danger, extra, extraReady = true, onClose, onAuthorized }: Props) {
  const [reason, setReason] = useState('')
  const [username, setUsername] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // La misma solicitud si se reintenta: el API no la duplica.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const [approvedId, setApprovedId] = useState<string | null>(null)

  const close = () => {
    setReason('')
    setUsername('')
    setPin('')
    setError(null)
    setApprovedId(null)
    setRequestId(crypto.randomUUID())
    onClose()
  }

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      let authId = approvedId
      if (!authId) {
        const view = await authorizationApprove({
          id: requestId,
          requestType,
          entityType,
          entityId,
          originalAmount: amount,
          requestedAmount: amount,
          reason: reason.trim(),
          supervisorUsername: username.trim(),
          supervisorPin: pin,
        })
        authId = view.id ?? requestId
        setApprovedId(authId)
      }
      await onAuthorized(authId, reason.trim())
      close()
    } catch (e) {
      setPin('')
      if (e instanceof ApiError && e.code === 'SELF_AUTHORIZATION') setError('Nadie puede autorizar su propia solicitud: pide el PIN a otro supervisor.')
      else setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const ready = extraReady && reason.trim() && username.trim() && pin
  return (
    <Modal open={open} title={title} onClose={close}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready) void submit()
        }}
      >
        <div className="m-0 text-sm leading-relaxed text-ink-2">{description}</div>
        {extra}
        <Field label="Motivo" htmlFor="auth-reason">
          <input id="auth-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} disabled={!!approvedId} autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Supervisor" htmlFor="auth-user">
            <input id="auth-user" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} className={inputClass} disabled={!!approvedId} />
          </Field>
          <Field label="PIN" htmlFor="auth-pin">
            <input id="auth-pin" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} className={inputClass} disabled={!!approvedId} />
          </Field>
        </div>
        {approvedId && <Notice tone="ok">Autorización aprobada. Si la acción falló, puedes reintentarla sin volver a pedir el PIN.</Notice>}
        {error && <Notice>{error}</Notice>}
        <Button type="submit" variant={danger ? 'danger' : 'primary'} busy={busy} disabled={!extraReady || (!ready && !approvedId)}>
          {confirmLabel}
        </Button>
      </form>
    </Modal>
  )
}
