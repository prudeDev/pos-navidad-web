import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { z } from 'zod'
import type { PermissionView, RoleView, UserView } from '@/api/generated/model'
import {
  getUserAdminListQueryKey,
  getUserAdminRolesQueryKey,
  useUserAdminCreate,
  useUserAdminList,
  useUserAdminPermissions,
  useUserAdminResetPassword,
  useUserAdminRoles,
  useUserAdminUnlock,
  useUserAdminUpdate,
  useUserAdminUpdateRole,
} from '@/api/generated/user-admin-controller/user-admin-controller'
import { errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { useSession } from '@/auth/useSession'
import { Page } from '@/components/Page'
import { PermissionMatrix } from '@/components/PermissionMatrix'
import { Segmented } from '@/components/Segmented'
import { Button, Card, CardTitle, Field, inputClass, Modal, Notice, Pill, Skeleton, Status } from '@/components/ui'
import { cx } from '@/lib/cx'
import { permissionGroups } from '@/lib/labels'
import { dec } from '@/lib/money'

const search = z.object({
  vista: z.enum(['usuarios', 'roles', 'matriz']).optional(),
  q: z.string().optional(),
})

export const Route = createFileRoute('/_app/usuarios')({
  validateSearch: search,
  beforeLoad: () => {
    if (!session.can('USERS_MANAGE')) throw redirect({ to: '/' })
  },
  component: UsersPage,
})

const PASSWORD_HINT = 'Al menos 10 caracteres, sin el nombre de usuario y que no sea una contraseña común.'

function UsersPage() {
  const s = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const vista = s.vista ?? 'usuarios'
  return (
    <Page title="Usuarios y roles" subtitle="Quién entra al sistema y qué puede hacer cada rol">
      <Card as="div">
        <Segmented
          label="Ver"
          value={vista}
          onChange={(v) => navigate({ search: (p) => ({ ...p, vista: v === 'usuarios' ? undefined : v }), replace: true })}
          options={[
            ['usuarios', 'Usuarios'],
            ['roles', 'Roles y permisos'],
            ['matriz', 'Matriz de permisos'],
          ]}
        />
      </Card>
      {vista === 'usuarios' ? <Users /> : vista === 'roles' ? <Roles /> : <PermissionMatrix />}
    </Page>
  )
}

type Dialog = { kind: 'new' } | { kind: 'edit'; user: UserView } | { kind: 'password'; user: UserView }

function Users() {
  const s = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const users = useUserAdminList()
  const roles = useUserAdminRoles()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const roleName = (code: string) => roles.data?.find((r) => r.code === code)?.name ?? code
  const term = (s.q ?? '').trim().toLowerCase()
  const rows = (users.data ?? []).filter((u) => !term || `${u.fullName} ${u.username} ${u.email ?? ''}`.toLowerCase().includes(term))
  const locked = (users.data ?? []).filter((u) => u.locked).length

  return (
    <>
      {done && <Notice tone="ok">{done}</Notice>}
      {locked > 0 && <Notice tone="warn">{locked === 1 ? 'Hay 1 usuario bloqueado' : `Hay ${locked} usuarios bloqueados`} por intentos fallidos de contraseña. Puedes desbloquearlos desde la lista.</Notice>}
      <Card className="flex min-w-0 flex-col gap-3" aria-label="Usuarios">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex min-w-[220px] flex-[1_1_260px] flex-col gap-1.5">
            <label htmlFor="uq" className="text-[13px] font-bold text-ink-2">
              Buscar
            </label>
            <input
              id="uq"
              type="search"
              placeholder="Nombre, usuario o correo"
              value={s.q ?? ''}
              onChange={(e) => navigate({ search: (p) => ({ ...p, q: e.target.value || undefined }), replace: true })}
              className={cx(inputClass, 'h-11')}
            />
          </div>
          <Button onClick={() => (setDone(null), setDialog({ kind: 'new' }))}>+ Nuevo usuario</Button>
        </div>
        {users.isPending ? (
          <Skeleton className="h-64" />
        ) : users.error ? (
          <Notice>{errorMessage(users.error)}</Notice>
        ) : rows.length === 0 ? (
          <p className="m-0 rounded-[18px] bg-frame p-5 text-sm text-muted">Nadie coincide con la búsqueda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 pr-2 font-semibold">Usuario</th>
                  <th className="p-2 font-semibold">Roles</th>
                  <th className="p-2 font-semibold">Estado</th>
                  <th className="p-2 font-semibold">PIN</th>
                  <th className="py-2 pl-2 text-right font-semibold">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id} className="border-t border-[#eef0ee] align-middle">
                    <td className="py-2.5 pr-2">
                      <span className="flex flex-col">
                        <span className={cx('font-bold', !u.active && 'text-muted')}>{u.fullName}</span>
                        <span className="text-xs text-muted">
                          {u.username}
                          {u.email ? ` · ${u.email}` : ''}
                        </span>
                      </span>
                    </td>
                    <td className="p-2">
                      <span className="flex flex-wrap gap-1">
                        {u.roles?.map((r) => (
                          <Pill key={r} tone={r === 'ADMIN' ? 'solid' : 'neutral'}>
                            {roleName(r)}
                          </Pill>
                        ))}
                      </span>
                    </td>
                    <td className="p-2">{!u.active ? <Status tone="neutral">Inactivo</Status> : u.locked ? <Status tone="bad">Bloqueado</Status> : <Status tone="ok">Activo</Status>}</td>
                    <td className="p-2 text-ink-2">{u.hasPin ? 'Configurado' : <span className="text-muted">—</span>}</td>
                    <td className="py-2 pl-2">
                      <span className="flex justify-end gap-1">
                        {u.locked && <UnlockButton user={u} onDone={setDone} />}
                        <button type="button" className="cursor-pointer rounded-full px-3 py-1.5 text-xs font-bold text-ink-2 hover:bg-soft" onClick={() => (setDone(null), setDialog({ kind: 'password', user: u }))}>
                          Contraseña
                        </button>
                        <button type="button" className="cursor-pointer rounded-full px-3 py-1.5 text-xs font-bold text-ink-2 hover:bg-soft" onClick={() => (setDone(null), setDialog({ kind: 'edit', user: u }))}>
                          Editar
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Modal
        open={!!dialog}
        title={!dialog ? '' : dialog.kind === 'new' ? 'Nuevo usuario' : dialog.kind === 'edit' ? `Editar a ${dialog.user.fullName}` : `Nueva contraseña para ${dialog.user.fullName}`}
        onClose={() => setDialog(null)}
      >
        {dialog?.kind === 'password' ? (
          <PasswordForm key={dialog.user.id} user={dialog.user} onDone={(m) => (setDialog(null), setDone(m))} />
        ) : dialog ? (
          <UserForm key={dialog.kind === 'edit' ? dialog.user.id : 'new'} user={dialog.kind === 'edit' ? dialog.user : null} roles={roles.data ?? []} onDone={(m) => (setDialog(null), setDone(m))} />
        ) : null}
      </Modal>
    </>
  )
}

function UnlockButton({ user, onDone }: { user: UserView; onDone: (m: string) => void }) {
  const queryClient = useQueryClient()
  const unlock = useUserAdminUnlock()
  return (
    <button
      type="button"
      disabled={unlock.isPending}
      className="cursor-pointer rounded-full bg-amber-soft px-3 py-1.5 text-xs font-bold text-amber-ink hover:bg-[#f9e2bf] disabled:opacity-60"
      onClick={() =>
        unlock.mutate(
          { id: user.id! },
          { onSuccess: async () => (await queryClient.invalidateQueries({ queryKey: getUserAdminListQueryKey() }), onDone(`${user.fullName} ya puede volver a entrar.`)) },
        )
      }
    >
      Desbloquear
    </button>
  )
}

function UserForm({ user, roles, onDone }: { user: UserView | null; roles: RoleView[]; onDone: (message: string) => void }) {
  const queryClient = useQueryClient()
  const me = useSession().user
  const create = useUserAdminCreate()
  const update = useUserAdminUpdate()
  const [username, setUsername] = useState('')
  const [fullName, setFullName] = useState(user?.fullName ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [password, setPassword] = useState('')
  const [selected, setSelected] = useState<string[]>(user?.roles ?? [])
  const [active, setActive] = useState(user?.active ?? true)
  const mutation = user ? update : create
  const usernameValid = /^[A-Za-z0-9._-]+$/.test(username.trim())
  const emailValid = !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const isMe = !!user && user.id === me?.id
  const ready = fullName.trim() && emailValid && selected.length > 0 && (user || (usernameValid && password.length >= 10))
  const toggle = (code: string) => setSelected((s) => (s.includes(code) ? s.filter((c) => c !== code) : [...s, code]))

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!ready) return
        const done = async (message: string) => {
          await queryClient.invalidateQueries({ queryKey: getUserAdminListQueryKey() })
          // Si cambiaste tus propios roles, la sesión se refresca para recibir los permisos nuevos.
          if (isMe) await session.refresh()
          onDone(message)
        }
        if (user) {
          update.mutate(
            { id: user.id!, data: { fullName: fullName.trim(), email: email.trim() || undefined, roles: selected, active } },
            { onSuccess: () => done(`Se guardaron los cambios de ${fullName.trim()}.`) },
          )
        } else {
          create.mutate(
            { data: { username: username.trim().toLowerCase(), fullName: fullName.trim(), email: email.trim() || undefined, password, roles: selected } },
            { onSuccess: (u) => done(`Usuario ${u.username} creado. Comparte la contraseña en persona; el usuario puede cambiarla en "Mi cuenta".`) },
          )
        }
      }}
    >
      {!user && (
        <Field label="Usuario" htmlFor="u-username" hint="Con lo que entra: letras, números, punto, guion o guion bajo." error={username && !usernameValid ? 'Solo letras, números, punto, guion o guion bajo' : undefined}>
          <input id="u-username" autoComplete="off" maxLength={80} value={username} onChange={(e) => setUsername(e.target.value)} className={inputClass} autoFocus />
        </Field>
      )}
      <Field label="Nombre completo" htmlFor="u-name">
        <input id="u-name" maxLength={160} value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} autoFocus={!!user} />
      </Field>
      <Field label="Correo (opcional)" htmlFor="u-email" error={emailValid ? undefined : 'Correo no válido'}>
        <input id="u-email" type="email" maxLength={160} value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
      </Field>
      {!user && (
        <Field label="Contraseña inicial" htmlFor="u-password" hint={PASSWORD_HINT}>
          <input id="u-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
        </Field>
      )}
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1.5 text-[13px] font-bold text-ink-2">Roles</legend>
        {roles.map((r) => (
          <label key={r.code} className={cx('flex cursor-pointer items-start gap-2.5 rounded-2xl p-3 text-sm', selected.includes(r.code!) ? 'bg-pine-wash ring-1 ring-pine/30' : 'bg-frame')}>
            <input type="checkbox" checked={selected.includes(r.code!)} onChange={() => toggle(r.code!)} className="mt-0.5 size-4 accent-[var(--color-pine)]" />
            <span className="flex flex-col">
              <span className="font-bold">{r.name}</span>
              {r.description && <span className="text-xs text-muted">{r.description}</span>}
            </span>
          </label>
        ))}
        {selected.length === 0 && <span className="text-xs text-red-ink">Elige al menos un rol</span>}
      </fieldset>
      {user && (
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} disabled={isMe} className="size-4 accent-[var(--color-pine)]" />
          Activo
          <span className="text-xs text-muted">{isMe ? '(no puedes desactivarte a ti)' : '· al desactivarlo se cierran sus sesiones'}</span>
        </label>
      )}
      {!!mutation.error && <Notice>{errorMessage(mutation.error)}</Notice>}
      <Button type="submit" busy={mutation.isPending} disabled={!ready}>
        {user ? 'Guardar cambios' : 'Crear usuario'}
      </Button>
    </form>
  )
}

function PasswordForm({ user, onDone }: { user: UserView; onDone: (message: string) => void }) {
  const queryClient = useQueryClient()
  const reset = useUserAdminResetPassword()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const mismatch = !!confirm && confirm !== password
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (password.length < 10 || mismatch) return
        reset.mutate(
          { id: user.id!, data: { newPassword: password } },
          { onSuccess: async () => (await queryClient.invalidateQueries({ queryKey: getUserAdminListQueryKey() }), onDone(`Contraseña de ${user.fullName} cambiada. Sus sesiones abiertas se cerraron.`)) },
        )
      }}
    >
      <p className="m-0 text-sm leading-relaxed text-ink-2">
        Úsalo cuando {user.fullName} olvidó su contraseña. Se cierran sus sesiones abiertas{user.locked ? ' y se desbloquea' : ''}.
      </p>
      <Field label="Nueva contraseña" htmlFor="rp-new" hint={PASSWORD_HINT}>
        <input id="rp-new" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} autoFocus />
      </Field>
      <Field label="Repite la contraseña" htmlFor="rp-confirm" error={mismatch ? 'No coincide' : undefined}>
        <input id="rp-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputClass} />
      </Field>
      {!!reset.error && <Notice>{errorMessage(reset.error)}</Notice>}
      <Button type="submit" busy={reset.isPending} disabled={password.length < 10 || confirm !== password}>
        Cambiar contraseña
      </Button>
    </form>
  )
}

function Roles() {
  const roles = useUserAdminRoles()
  const permissions = useUserAdminPermissions()
  if (roles.isPending || permissions.isPending) return <Skeleton className="h-96 rounded-3xl" />
  if (roles.error || permissions.error || !roles.data || !permissions.data) return <Notice>{errorMessage(roles.error ?? permissions.error)}</Notice>
  return (
    <>
      <Notice tone="warn">Los cambios aplican a todos los usuarios con ese rol. Los celulares los reciben en su siguiente sincronización.</Notice>
      <div className="flex flex-wrap items-start gap-5">
        {roles.data.map((r) => (
          <RoleCard key={r.id} role={r} catalog={permissions.data} />
        ))}
      </div>
    </>
  )
}

function RoleCard({ role, catalog }: { role: RoleView; catalog: PermissionView[] }) {
  const queryClient = useQueryClient()
  const update = useUserAdminUpdateRole()
  const [selected, setSelected] = useState<string[]>(role.permissions ?? [])
  const [discount, setDiscount] = useState(dec(role.maxDiscountPercent ?? 0).toString())
  const [saved, setSaved] = useState(false)
  const isAdmin = role.code === 'ADMIN'
  const discountValid = /^\d{1,3}(\.\d{1,2})?$/.test(discount) && dec(discount).lte(100)
  const dirty = discount !== dec(role.maxDiscountPercent ?? 0).toString() || [...selected].sort().join() !== [...(role.permissions ?? [])].sort().join()
  const known = new Set(permissionGroups.flatMap((g) => g.codes))
  const groups = [...permissionGroups, { title: 'Otros', codes: catalog.map((p) => p.code!).filter((c) => !known.has(c)) }].filter((g) => g.codes.length)
  const describe = (code: string) => catalog.find((p) => p.code === code)?.description ?? code
  const toggle = (code: string) => (setSaved(false), setSelected((s) => (s.includes(code) ? s.filter((c) => c !== code) : [...s, code])))

  return (
    <Card className="flex min-w-0 flex-[1_1_340px] flex-col gap-3.5">
      <CardTitle title={role.name} subtitle={role.description ?? undefined} action={<Pill tone="neutral">{selected.length} permisos</Pill>} />
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault()
          if (!discountValid || !dirty) return
          update.mutate(
            { id: role.id!, data: { maxDiscountPercent: discount, permissions: selected } },
            {
              onSuccess: async () => {
                setSaved(true)
                await queryClient.invalidateQueries({ queryKey: getUserAdminRolesQueryKey() })
                // Si el rol es tuyo, tus permisos también cambian.
                if (session.user()?.roles?.includes(role.code!)) await session.refresh()
              },
            },
          )
        }}
      >
        <Field label="Descuento máximo sin autorización (%)" htmlFor={`d-${role.id}`} error={discountValid ? undefined : 'Entre 0 y 100, hasta 2 decimales'}>
          <input id={`d-${role.id}`} inputMode="decimal" value={discount} onChange={(e) => (setSaved(false), setDiscount(e.target.value))} className={cx(inputClass, 'tabular max-w-40')} />
        </Field>
        {groups.map((g) => (
          <fieldset key={g.title} className="m-0 flex flex-col gap-1 border-0 p-0">
            <legend className="mb-1 text-xs font-bold tracking-wide text-muted uppercase">{g.title}</legend>
            {g.codes
              .filter((c) => catalog.some((p) => p.code === c))
              .map((code) => {
                const locked = isAdmin && code === 'USERS_MANAGE'
                return (
                  <label key={code} className={cx('flex items-start gap-2.5 rounded-xl px-2 py-1.5 text-sm', locked ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-frame')}>
                    <input type="checkbox" checked={selected.includes(code)} disabled={locked} onChange={() => toggle(code)} className="mt-0.5 size-4 accent-[var(--color-pine)]" />
                    <span>
                      {describe(code)}
                      {locked && <span className="block text-xs text-muted">El administrador siempre puede administrar usuarios.</span>}
                    </span>
                  </label>
                )
              })}
          </fieldset>
        ))}
        {!!update.error && <Notice>{errorMessage(update.error)}</Notice>}
        {saved && !dirty && <Notice tone="ok">Rol actualizado.</Notice>}
        <Button type="submit" busy={update.isPending} disabled={!dirty || !discountValid}>
          Guardar {role.name?.toLowerCase()}
        </Button>
      </form>
    </Card>
  )
}
