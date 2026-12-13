import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, redirect } from '@tanstack/react-router'
import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { getSettingsListQueryKey, settingsUpdate, useSettingsList } from '@/api/generated/settings-controller/settings-controller'
import { errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { Page } from '@/components/Page'
import { Button, Card, CardTitle, Field, inputClass, Notice, selectClass, Skeleton } from '@/components/ui'
import { type BankAccount, bankAccountErrors, bankQrText, emptyBankAccount } from '@/lib/bank'
import { cx } from '@/lib/cx'

export const Route = createFileRoute('/_app/configuracion')({
  beforeLoad: () => {
    if (!session.can('SETTINGS_MANAGE')) throw redirect({ to: '/' })
  },
  component: SettingsPage,
})

type Expiration = { month: number; day: number; time: string; zone: string }
type Ticket = { businessName: string; returnPolicy: string }

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

type NumberKey = 'authorization_ttl_minutes' | 'app_lock_minutes' | 'offline_warning_minutes' | 'offline_max_minutes' | 'max_clock_skew_seconds'

const numberFields: { key: NumberKey; label: string; unit: string; min: number; max: number; hint: string }[] = [
  { key: 'app_lock_minutes', label: 'Bloqueo por inactividad', unit: 'min', min: 1, max: 240, hint: 'Tras este tiempo sin uso, el panel y el celular piden la contraseña otra vez.' },
  { key: 'offline_warning_minutes', label: 'Aviso de tiempo sin conexión', unit: 'min', min: 5, max: 1439, hint: 'El celular avisa al vendedor que debe conectarse pronto.' },
  { key: 'offline_max_minutes', label: 'Máximo sin conexión', unit: 'min', min: 15, max: 1440, hint: 'Pasado este tiempo, el celular deja de vender hasta sincronizar.' },
  { key: 'max_clock_skew_seconds', label: 'Diferencia de reloj tolerada', unit: 's', min: 30, max: 3600, hint: 'Si el reloj del celular se aleja más, la venta va a la bandeja de revisión.' },
  { key: 'authorization_ttl_minutes', label: 'Vigencia de una autorización', unit: 'min', min: 1, max: 120, hint: 'Tiempo para usar el PIN de un supervisor antes de que caduque.' },
]

function SettingsPage() {
  const settings = useSettingsList()
  const [saved, setSaved] = useState(false)
  if (settings.isPending) return <Page title="Configuración">{<Skeleton className="h-96 rounded-3xl" />}</Page>
  if (settings.error || !settings.data) return <Page title="Configuración">{<Notice>{errorMessage(settings.error)}</Notice>}</Page>
  const data = settings.data as Record<string, unknown>
  // Se rearma al guardar para partir siempre de lo que quedó en el servidor.
  return (
    <Page title="Configuración" subtitle="Reglas de operación de la tienda y de los celulares">
      {saved && <Notice tone="ok">Configuración guardada. Los celulares la reciben en su siguiente sincronización.</Notice>}
      <SettingsForm key={JSON.stringify(data)} data={data} onSaved={setSaved} />
    </Page>
  )
}

function SettingsForm({ data, onSaved }: { data: Record<string, unknown>; onSaved: (saved: boolean) => void }) {
  const queryClient = useQueryClient()
  const original = Object.fromEntries(numberFields.map((f) => [f.key, String(data[f.key] ?? '')])) as Record<NumberKey, string>
  const originalExp = data.voucher_expiration as Expiration
  const [values, setValues] = useState(original)
  const [exp, setExp] = useState<Expiration>(originalExp)
  const originalTicket = data.ticket as Ticket | undefined
  const [ticket, setTicket] = useState<Ticket | undefined>(originalTicket)
  const originalBank = { ...emptyBankAccount, ...(data.bank_account as Partial<BankAccount> | undefined) }
  const [bank, setBank] = useState<BankAccount>(originalBank)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const setSaved = onSaved
  const bankErrors = bankAccountErrors(bank)
  const bankChanged = JSON.stringify(bank) !== JSON.stringify(originalBank)

  const errors: Partial<Record<NumberKey, string>> = {}
  for (const f of numberFields) {
    const v = values[f.key]
    if (!/^\d+$/.test(v) || Number(v) < f.min || Number(v) > f.max) errors[f.key] = `Entre ${f.min} y ${f.max}`
  }
  if (!errors.offline_warning_minutes && !errors.offline_max_minutes && Number(values.offline_warning_minutes) >= Number(values.offline_max_minutes)) {
    errors.offline_warning_minutes = 'Debe ser menor que el máximo sin conexión'
  }
  const daysInMonth = new Date(2024, exp.month, 0).getDate()
  const expValid = exp.day >= 1 && exp.day <= daysInMonth && /^\d{2}:\d{2}(:\d{2})?$/.test(exp.time)
  const changedKeys = numberFields.filter((f) => values[f.key] !== original[f.key]).map((f) => f.key)
  const expChanged = JSON.stringify(exp) !== JSON.stringify(originalExp)
  const ticketChanged = JSON.stringify(ticket) !== JSON.stringify(originalTicket)
  const ticketNameError = ticket && !ticket.businessName.trim() ? 'Escribe el nombre' : undefined
  const dirty = changedKeys.length > 0 || expChanged || ticketChanged || bankChanged
  const valid = Object.keys(errors).length === 0 && expValid && !ticketNameError && Object.keys(bankErrors).length === 0

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      // Si el máximo sube, va primero para que el aviso nuevo quepa debajo; si baja, primero el aviso.
      const raisingMax = Number(values.offline_max_minutes) > Number(original.offline_max_minutes)
      const order = [...changedKeys].sort((a, b) => {
        const rank = (k: NumberKey) => (k === 'offline_max_minutes' ? (raisingMax ? 0 : 2) : k === 'offline_warning_minutes' ? 1 : 1)
        return rank(a) - rank(b)
      })
      for (const key of order) await settingsUpdate(key, Number(values[key]))
      if (expChanged) await settingsUpdate('voucher_expiration', { ...exp, time: exp.time.length === 5 ? `${exp.time}:00` : exp.time })
      if (ticketChanged && ticket) await settingsUpdate('ticket', { businessName: ticket.businessName.trim(), returnPolicy: ticket.returnPolicy.trim() })
      if (bankChanged) await settingsUpdate('bank_account', { bank: bank.bank.trim(), holder: bank.holder.trim(), clabe: bank.clabe, accountNumber: bank.accountNumber, cardNumber: bank.cardNumber })
      await queryClient.invalidateQueries({ queryKey: getSettingsListQueryKey() })
      setSaved(true)
    } catch (e) {
      setError(e)
      await queryClient.invalidateQueries({ queryKey: getSettingsListQueryKey() })
    } finally {
      setSaving(false)
    }
  }

  const numberField = (key: NumberKey) => {
    const f = numberFields.find((x) => x.key === key)!
    return (
      <Field key={key} label={`${f.label} (${f.unit})`} htmlFor={`s-${key}`} hint={f.hint} error={errors[key]}>
        <input
          id={`s-${key}`}
          inputMode="numeric"
          value={values[key]}
          onChange={(e) => (setSaved(false), setValues((v) => ({ ...v, [key]: e.target.value.replace(/\D/g, '') })))}
          className={cx(inputClass, 'tabular max-w-40', values[key] !== original[key] && 'ring-1 ring-amber-ring')}
        />
      </Field>
    )
  }

  return (
    <>
      <div className="flex flex-wrap items-start gap-5">
        <Card className="flex flex-[1_1_320px] flex-col gap-4">
          <CardTitle title="Celulares y sesiones" subtitle="Cuánto pueden trabajar sin conexión y cuándo se bloquean" />
          {numberField('app_lock_minutes')}
          {numberField('offline_warning_minutes')}
          {numberField('offline_max_minutes')}
          {numberField('max_clock_skew_seconds')}
        </Card>
        <div className="flex flex-[1_1_320px] flex-col gap-5">
          <Card className="flex flex-col gap-4">
            <CardTitle title="Autorizaciones" />
            {numberField('authorization_ttl_minutes')}
          </Card>
          <Card className="flex flex-col gap-4">
            <CardTitle title="Vencimiento de vales" subtitle="Todos los vales del año vencen el mismo día" />
            <div className="flex flex-wrap gap-3">
              <div className="flex-[2_1_150px]">
                <Field label="Mes" htmlFor="v-month">
                  <select id="v-month" value={exp.month} onChange={(e) => (setSaved(false), setExp({ ...exp, month: Number(e.target.value) }))} className={selectClass}>
                    {MONTHS.map((m, i) => (
                      <option key={m} value={i + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="flex-[1_1_80px]">
                <Field label="Día" htmlFor="v-day" error={exp.day >= 1 && exp.day <= daysInMonth ? undefined : `1 a ${daysInMonth}`}>
                  <input id="v-day" inputMode="numeric" value={exp.day || ''} onChange={(e) => (setSaved(false), setExp({ ...exp, day: Number(e.target.value.replace(/\D/g, '')) }))} className={cx(inputClass, 'tabular')} />
                </Field>
              </div>
              <div className="flex-[2_1_140px]">
                <Field label="Hora" htmlFor="v-time">
                  <input id="v-time" type="time" step={1} value={exp.time} onChange={(e) => (setSaved(false), setExp({ ...exp, time: e.target.value }))} className={cx(inputClass, 'tabular')} />
                </Field>
              </div>
            </div>
            <p className="m-0 text-sm text-ink-2">
              Los vales vencen el <strong>{exp.day} de {MONTHS[exp.month - 1]}</strong> a las {exp.time.slice(0, 5)}, hora del centro de México.
            </p>
          </Card>
          {ticket ? (
            <Card className="flex flex-col gap-4">
              <CardTitle title="Ticket" subtitle="Lo que imprimen todos los celulares en el ticket de venta" />
              <Field label="Nombre del negocio" htmlFor="t-name" error={ticketNameError} hint={`${ticket.businessName.length}/64`}>
                <input id="t-name" maxLength={64} value={ticket.businessName} onChange={(e) => (setSaved(false), setTicket({ ...ticket, businessName: e.target.value }))} className={inputClass} />
              </Field>
              <Field label="Política de devoluciones" htmlFor="t-policy" hint={`Se imprime al final del ticket · ${ticket.returnPolicy.length}/192`}>
                <textarea id="t-policy" rows={3} maxLength={192} value={ticket.returnPolicy} onChange={(e) => (setSaved(false), setTicket({ ...ticket, returnPolicy: e.target.value }))} className={cx(inputClass, 'h-auto py-2')} />
              </Field>
            </Card>
          ) : null}
        </div>
      </div>
      <BankAccountCard
        value={bank}
        errors={bankErrors}
        onChange={(next) => {
          setSaved(false)
          setBank(next)
        }}
      />
      {!!error && <Notice>{errorMessage(error)}</Notice>}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <span className="mr-auto text-sm text-muted">{dirty ? 'Hay cambios sin guardar' : 'Sin cambios'}</span>
        <Button variant="white" disabled={!dirty || saving} onClick={() => (setValues(original), setExp(originalExp), setTicket(originalTicket), setBank(originalBank), setError(null))}>
          Descartar
        </Button>
        <Button busy={saving} disabled={!dirty || !valid} onClick={() => void save()}>
          Guardar configuración
        </Button>
      </div>
    </>
  )
}

function BankAccountCard({ value, errors, onChange }: { value: BankAccount; errors: Partial<Record<keyof BankAccount, string>>; onChange: (v: BankAccount) => void }) {
  const [rendered, setRendered] = useState<{ text: string; url: string | null } | null>(null)
  const text = bankQrText(value)
  useEffect(() => {
    if (!text) return
    let live = true
    QRCode.toDataURL(text, { width: 220, margin: 1, errorCorrectionLevel: 'M' }).then(
      (url) => live && setRendered({ text, url }),
      () => live && setRendered({ text, url: null }),
    )
    return () => {
      live = false
    }
  }, [text])
  const qr = text && rendered?.text === text ? rendered.url : null
  const digits = (key: keyof BankAccount, label: string, max: number, hint?: string) => (
    <Field label={label} htmlFor={`b-${key}`} error={errors[key]} hint={hint}>
      <input id={`b-${key}`} inputMode="numeric" maxLength={max} value={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.value.replace(/\D/g, '') })} className={cx(inputClass, 'tabular font-mono')} />
    </Field>
  )
  return (
    <Card className="flex flex-wrap items-start gap-6">
      <div className="flex min-w-0 flex-[3_1_420px] flex-col gap-4">
        <CardTitle title="Cuenta para transferencias" subtitle="Los celulares la muestran con un QR al cobrar con transferencia" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Banco" htmlFor="b-bank">
            <input id="b-bank" maxLength={60} value={value.bank} onChange={(e) => onChange({ ...value, bank: e.target.value })} className={inputClass} placeholder="Por ejemplo: BBVA" />
          </Field>
          <Field label="Titular" htmlFor="b-holder">
            <input id="b-holder" maxLength={100} value={value.holder} onChange={(e) => onChange({ ...value, holder: e.target.value })} className={inputClass} />
          </Field>
          {digits('clabe', 'CLABE', 18, '18 dígitos')}
          {digits('accountNumber', 'Número de cuenta (opcional)', 20)}
          {digits('cardNumber', 'Número de tarjeta (opcional)', 16, 'Para depósitos en OXXO o tienda')}
        </div>
      </div>
      <div className="flex flex-[1_1_220px] flex-col items-center gap-2 rounded-[18px] bg-frame p-4 text-center">
        {qr ? <img src={qr} alt="QR con los datos de la cuenta" className="size-[200px] rounded-xl bg-white p-2" /> : <div className="flex size-[200px] items-center justify-center rounded-xl bg-white text-sm text-muted">Sin datos todavía</div>}
        <span className="text-xs text-muted">Vista previa: el cliente lo escanea con la cámara de su celular y ve estos datos para copiarlos en su app del banco.</span>
      </div>
    </Card>
  )
}
