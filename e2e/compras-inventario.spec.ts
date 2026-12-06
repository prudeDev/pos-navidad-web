import { unique } from './support/env'
import { expect, test } from './support/fixtures'

test('una compra recibida sube la existencia y un conteo la corrige', async ({ admin, api }) => {
  const product = await api.createProduct()
  const supplier = unique('Proveedor e2e ')

  await admin.getByRole('link', { name: 'Compras', exact: true }).click()
  await admin.getByRole('button', { name: '+ Agregar' }).click()
  const dialog = admin.locator('dialog[open]')
  await dialog.getByLabel('Nombre').fill(supplier)
  await dialog.getByRole('button', { name: 'Agregar proveedor' }).click()
  await expect(admin.getByText(supplier)).toBeVisible()

  await admin.getByRole('link', { name: '+ Nueva compra' }).click()
  await admin.getByLabel('Proveedor').selectOption({ label: supplier })
  await admin.getByLabel('Buscar producto para agregar').fill(product.name)
  await admin.getByRole('option').filter({ hasText: product.name }).first().getByRole('button').first().click()
  await admin.getByLabel(/^Cantidad de/).fill('10')
  await admin.getByLabel(/^Costo de/).fill('18')
  await admin.getByRole('button', { name: 'Guardar borrador' }).click()
  await admin.getByRole('button', { name: 'Confirmar recepción' }).click()
  await admin.getByRole('button', { name: 'Sí, llegó todo' }).click()
  await expect(admin.getByText(/la mercancía entró al inventario/)).toBeVisible()

  await admin.getByRole('link', { name: new RegExp(product.name) }).first().click()
  await expect(admin.getByRole('heading', { name: 'Movimientos' })).toBeVisible()
  await expect(admin.locator('span.tabular').filter({ hasText: /^10$/ }).first()).toBeVisible()

  await admin.getByLabel(/¿Cuánto hay\?/).fill('8')
  await admin.getByLabel('Motivo').fill('Conteo e2e: 2 rotas')
  await admin.getByRole('button', { name: 'Registrar ajuste' }).click()
  await expect(admin.getByText(/Ajuste registrado\. Existencia: 8/)).toBeVisible()
})
