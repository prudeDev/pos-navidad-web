import { TEST_PASSWORD, unique } from './support/env'
import { expect, signIn, test } from './support/fixtures'

test('el admin da de alta a un vendedor, que no puede entrar a reportes', async ({ admin, browser }) => {
  const username = unique('vend')
  await admin.getByRole('link', { name: 'Usuarios y roles' }).click()
  await admin.getByRole('button', { name: '+ Nuevo usuario' }).click()
  const dialog = admin.locator('dialog[open]')
  await dialog.getByLabel('Usuario').fill(username)
  await dialog.getByLabel('Nombre completo').fill('Vendedora de prueba')
  await dialog.getByLabel('Contraseña inicial').fill(TEST_PASSWORD)
  await dialog.getByRole('checkbox', { name: /Vendedor/ }).check()
  await dialog.getByRole('button', { name: 'Crear usuario' }).click()
  await expect(admin.getByText(`Usuario ${username} creado`)).toBeVisible()

  const context = await browser.newContext()
  const seller = await context.newPage()
  await signIn(seller, username, TEST_PASSWORD)
  await seller.goto('/reportes')
  await expect(seller).not.toHaveURL(/\/reportes/)
  await context.close()
})

test('la matriz de permisos protege al administrador y descarta cambios', async ({ admin }) => {
  await admin.getByRole('link', { name: 'Usuarios y roles' }).click()
  await admin.getByRole('button', { name: 'Matriz de permisos' }).or(admin.getByRole('radio', { name: 'Matriz de permisos' })).first().click()
  const box = (permission: string, role: string) => admin.getByRole('row', { name: new RegExp(permission) }).getByRole('checkbox', { name: new RegExp(role) })
  await expect(box('Administrar usuarios y roles', 'Administrador')).toBeDisabled()

  const reports = box('Consultar reportes', 'Supervisor')
  const before = await reports.isChecked()
  await reports.click()
  await expect(admin.getByText(/sin guardar/)).toBeVisible()
  await admin.getByRole('button', { name: 'Descartar' }).click()
  await expect(admin.getByText('Sin cambios')).toBeVisible()
  expect(await reports.isChecked()).toBe(before)
})
