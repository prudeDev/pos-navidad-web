import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { PermissionView, RoleView } from '@/api/generated/model'
import { getUserAdminRolesQueryKey, useUserAdminPermissions, useUserAdminRoles, userAdminUpdateRole } from '@/api/generated/user-admin-controller/user-admin-controller'
import { errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { cx } from '@/lib/cx'
import { permissionGroups } from '@/lib/labels'
import { dec } from '@/lib/money'
import { Button, Card, Notice, Skeleton } from './ui'

/** Permisos en filas y perfiles en columnas: se marca qué puede hacer cada perfil y se guarda todo junto. */
export function PermissionMatrix() {
  const roles = useUserAdminRoles()
  const permissions = useUserAdminPermissions()
  const [saved, setSaved] = useState<string | null>(null)
  if (roles.isPending || permissions.isPending) return <Skeleton className="h-[600px] rounded-3xl" />
  if (roles.error || permissions.error || !roles.data || !permissions.data) return <Notice>{errorMessage(roles.error ?? permissions.error)}</Notice>
  // Al guardar, los datos cambian y la matriz arranca de nuevo desde lo que quedó en el servidor.
  const version = roles.data.map((r) => `${r.id}:${r.maxDiscountPercent}:${[...(r.permissions ?? [])].sort().join()}`).join('|')
  const rank = (code?: string) => {
    const i = ORDER.indexOf(code ?? '')
    return i < 0 ? ORDER.length : i
  }
  const ordered = [...roles.data].sort((a, b) => rank(a.code) - rank(b.code))
  return (
    <>
      {saved && <Notice tone="ok">{saved}</Notice>}
      <Matrix key={version} roles={ordered} catalog={permissions.data} onSaved={setSaved} />
    </>
  )
}

/** Columnas de más a menos acceso; un perfil nuevo va al final. */
const ORDER = ['ADMIN', 'SUPERVISOR', 'CASHIER']

type Draft = Record<string, { permissions: string[]; discount: string }>

const fromRoles = (roles: RoleView[]): Draft =>
  Object.fromEntries(
    roles.map((r) => [
      r.id!,
      {
        permissions: [...(r.permissions ?? [])],
        discount: dec(r.maxDiscountPercent ?? 0).toString(),
      },
    ]),
  )

const discountValid = (v: string) => /^\d{1,3}(\.\d{1,2})?$/.test(v) && dec(v).lte(100)

function Matrix({ roles, catalog, onSaved }: { roles: RoleView[]; catalog: PermissionView[]; onSaved: (message: string | null) => void }) {
  const queryClient = useQueryClient()
  const original = fromRoles(roles)
  const [draft, setDraft] = useState<Draft>(original)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const known = new Set(permissionGroups.flatMap((g) => g.codes))
  const groups = [
    ...permissionGroups,
    {
      title: 'Otros',
      codes: catalog.map((p) => p.code!).filter((c) => !known.has(c)),
    },
  ]
    .map((g) => ({
      ...g,
      codes: g.codes.filter((c) => catalog.some((p) => p.code === c)),
    }))
    .filter((g) => g.codes.length)
  const describe = (code: string) => catalog.find((p) => p.code === code)?.description ?? code
  const locked = (role: RoleView, code: string) => role.code === 'ADMIN' && code === 'USERS_MANAGE'
  const has = (roleId: string, code: string) => draft[roleId].permissions.includes(code)
  const was = (roleId: string, code: string) => original[roleId].permissions.includes(code)

  const changedRoles = roles.filter((r) => {
    const d = draft[r.id!],
      o = original[r.id!]
    return d.discount !== o.discount || [...d.permissions].sort().join() !== [...o.permissions].sort().join()
  })
  const changes = roles.reduce((n, r) => n + catalog.filter((p) => has(r.id!, p.code!) !== was(r.id!, p.code!)).length + (draft[r.id!].discount !== original[r.id!].discount ? 1 : 0), 0)
  const allValid = roles.every((r) => discountValid(draft[r.id!].discount))

  const edit = (roleId: string, patch: Partial<Draft[string]>) => {
    onSaved(null)
    setError(null)
    setDraft((d) => ({ ...d, [roleId]: { ...d[roleId], ...patch } }))
  }
  const toggle = (role: RoleView, code: string) => {
    if (locked(role, code)) return
    const current = draft[role.id!].permissions
    edit(role.id!, {
      permissions: current.includes(code) ? current.filter((c) => c !== code) : [...current, code],
    })
  }
  const setGroup = (role: RoleView, codes: string[], on: boolean) => {
    const current = new Set(draft[role.id!].permissions)
    for (const c of codes) {
      if (locked(role, c)) continue
      if (on) current.add(c)
      else current.delete(c)
    }
    edit(role.id!, { permissions: [...current] })
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      for (const r of changedRoles) {
        await userAdminUpdateRole(r.id!, {
          maxDiscountPercent: draft[r.id!].discount,
          permissions: draft[r.id!].permissions,
        })
      }
      const names = changedRoles.map((r) => r.name).join(', ')
      // Si uno de los perfiles es el tuyo, tus permisos también cambian.
      if (changedRoles.some((r) => session.user()?.roles?.includes(r.code!))) await session.refresh()
      await queryClient.invalidateQueries({
        queryKey: getUserAdminRolesQueryKey(),
      })
      // El aviso sale cuando la matriz ya muestra lo guardado, para no perder clics a medio recargar.
      onSaved(`Permisos guardados: ${names}.`)
    } catch (e) {
      setError(e)
      await queryClient.invalidateQueries({
        queryKey: getUserAdminRolesQueryKey(),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Notice tone="warn">Los cambios aplican a todos los usuarios de cada perfil. Los celulares los reciben en su siguiente sincronización.</Notice>
      <Card className="flex min-w-0 flex-col gap-3" aria-label="Matriz de permisos">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-[1] bg-white py-2 pr-3 text-left text-xs font-semibold text-muted">Permiso</th>
                {roles.map((r) => (
                  <th key={r.id} scope="col" className="w-36 px-2 py-2 text-center">
                    <span className="flex flex-col items-center">
                      <span className="text-sm font-bold">{r.name}</span>
                      <span className="text-xs font-normal text-muted">{draft[r.id!].permissions.length} permisos</span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-line">
                <th scope="row" className="sticky left-0 z-[1] bg-white py-2.5 pr-3 text-left font-semibold">
                  Descuento máximo sin autorización
                  <span className="block text-xs font-normal text-muted">Arriba de esto se pide el PIN de un supervisor</span>
                </th>
                {roles.map((r) => {
                  const v = draft[r.id!].discount
                  const changed = v !== original[r.id!].discount
                  return (
                    <td key={r.id} className="px-2 py-2 text-center">
                      <label className="sr-only" htmlFor={`m-d-${r.id}`}>
                        Descuento máximo de {r.name}
                      </label>
                      <span className="inline-flex items-center gap-1">
                        <input
                          id={`m-d-${r.id}`}
                          inputMode="decimal"
                          value={v}
                          onChange={(e) => edit(r.id!, { discount: e.target.value })}
                          disabled={saving}
                          aria-invalid={!discountValid(v)}
                          className={cx(
                            'tabular h-9 w-16 rounded-full border-0 bg-frame px-3 text-center text-sm outline-none focus:ring-2 focus:ring-pine/40',
                            changed && 'bg-amber-soft ring-1 ring-amber-ring',
                            !discountValid(v) && 'bg-red-soft ring-1 ring-red',
                          )}
                        />
                        <span className="text-muted">%</span>
                      </span>
                    </td>
                  )
                })}
              </tr>
              {groups.map((g) => (
                <GroupRows key={g.title} saving={saving} title={g.title} codes={g.codes} roles={roles} describe={describe} has={has} was={was} locked={locked} toggle={toggle} setGroup={setGroup} />
              ))}
            </tbody>
          </table>
        </div>
        {!!error && <Notice>{errorMessage(error)}</Notice>}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-3">
          <span className="mr-auto text-sm text-muted">
            {changes === 0 ? 'Sin cambios' : `${changes} ${changes === 1 ? 'cambio sin guardar' : 'cambios sin guardar'} en ${changedRoles.map((r) => r.name).join(', ')}`}
          </span>
          <Button variant="soft" disabled={changes === 0 || saving} onClick={() => (setDraft(original), setError(null))}>
            Descartar
          </Button>
          <Button busy={saving} disabled={changes === 0 || !allValid} onClick={() => void save()}>
            Guardar cambios
          </Button>
        </div>
      </Card>
    </>
  )
}

type GroupProps = {
  saving: boolean
  title: string
  codes: string[]
  roles: RoleView[]
  describe: (code: string) => string
  has: (roleId: string, code: string) => boolean
  was: (roleId: string, code: string) => boolean
  locked: (role: RoleView, code: string) => boolean
  toggle: (role: RoleView, code: string) => void
  setGroup: (role: RoleView, codes: string[], on: boolean) => void
}

function GroupRows({ saving, title, codes, roles, describe, has, was, locked, toggle, setGroup }: GroupProps) {
  return (
    <>
      <tr className="border-t border-line bg-frame">
        <th scope="rowgroup" className="sticky left-0 z-[1] bg-frame py-2 pr-3 pl-2 text-left text-xs font-bold tracking-wide text-ink-2 uppercase">
          {title}
        </th>
        {roles.map((r) => {
          const on = codes.filter((c) => has(r.id!, c)).length
          const all = on === codes.length
          return (
            <td key={r.id} className="px-2 py-1.5 text-center">
              <button
                type="button"
                onClick={() => setGroup(r, codes, !all)}
                disabled={saving}
                className="cursor-pointer rounded-full px-2.5 py-1 text-xs font-bold text-ink-2 hover:bg-white"
                aria-label={`${all ? 'Quitar' : 'Dar'} todos los permisos de ${title} a ${r.name}`}
              >
                {on}/{codes.length} · {all ? 'quitar todos' : 'todos'}
              </button>
            </td>
          )
        })}
      </tr>
      {codes.map((code) => (
        <tr key={code} className="border-t border-[#eef0ee] hover:bg-[#fafbfa]">
          <th scope="row" className="sticky left-0 z-[1] bg-white py-2 pr-3 pl-2 text-left font-normal">
            {describe(code)}
          </th>
          {roles.map((r) => {
            const checked = has(r.id!, code)
            const changed = checked !== was(r.id!, code)
            const isLocked = locked(r, code)
            return (
              <td key={r.id} className="px-2 py-1.5 text-center">
                <label
                  className={cx(
                    'inline-flex size-9 items-center justify-center rounded-full',
                    isLocked ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-soft',
                    changed && 'bg-amber-soft ring-1 ring-amber-ring',
                  )}
                  title={isLocked ? 'El administrador siempre puede administrar usuarios' : changed ? 'Cambio sin guardar' : undefined}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={isLocked || saving}
                    onChange={() => toggle(r, code)}
                    aria-label={`${describe(code)} — ${r.name}`}
                    className="size-[18px] accent-[var(--color-pine)]"
                  />
                </label>
              </td>
            )
          })}
        </tr>
      ))}
    </>
  )
}
