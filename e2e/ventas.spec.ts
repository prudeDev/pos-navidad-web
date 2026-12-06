import { expect, openSale, test } from './support/fixtures'

test('una venta que sube el celular aparece en el panel con su detalle', async ({ admin, api }) => {
  const product = await api.createProduct()
  const session = await api.openCashSession()
  const device = await api.device()
  const sale = await device.sell(session, product.presentationId, 2, '100.00', { method: 'CASH', amount: '200.00', tendered: '500.00' })

  await openSale(admin, sale.folio)
  await expect(admin.getByText(product.name)).toBeVisible()
  await expect(admin.getByText(device.cashier.fullName).first()).toBeVisible()
})

test('una transferencia se confirma desde el panel', async ({ admin, api }) => {
  const product = await api.createProduct()
  const session = await api.openCashSession()
  const device = await api.device()
  const sale = await device.sell(session, product.presentationId, 1, '350.00', { method: 'TRANSFER', amount: '350.00' })

  await admin.getByRole('link', { name: /Transferencias/ }).click()
  await admin.getByRole('button', { name: new RegExp(sale.folio) }).click()
  await expect(admin.getByRole('heading', { name: `Venta ${sale.folio}` })).toBeVisible()
  await admin.getByRole('button', { name: 'Confirmar: el dinero llegó' }).click()
  await expect(admin.getByRole('button', { name: new RegExp(sale.folio) })).toHaveCount(0)

  await openSale(admin, sale.folio)
  await expect(admin.getByText('Confirmado').first()).toBeVisible()
})
