import { readFile } from 'node:fs/promises'
import { expect, test, openMenu } from './support/fixtures'

test('el reporte de ventas muestra la venta y se descarga en Excel', async ({ admin, api }) => {
  const product = await api.createProduct()
  const session = await api.openCashSession()
  const device = await api.device()
  await device.sell(session, product.presentationId, 3, '100.00', { method: 'CASH', amount: '300.00', tendered: '300.00' })

  await admin.goto('/reportes?por=USER')
  await admin.getByRole('radio', { name: 'Hoy' }).or(admin.getByRole('button', { name: 'Hoy', exact: true })).first().click()
  const row = admin.getByRole('row', { name: new RegExp(device.cashier.fullName) })
  await expect(row).toContainText('$300.00')

  const [download] = await Promise.all([admin.waitForEvent('download'), admin.getByRole('button', { name: 'Excel', exact: true }).click()])
  expect(download.suggestedFilename()).toMatch(/^reporte-ventas_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.xlsx$/)
  // Un .xlsx es un ZIP: empieza con "PK".
  expect((await readFile(await download.path())).subarray(0, 2).toString()).toBe('PK')
})

test('la configuración no deja guardar un aviso sin conexión mayor que el máximo', async ({ admin }) => {
  await openMenu(admin, 'Administración', 'Configuración')
  const warning = admin.getByLabel(/Aviso de tiempo sin conexión/)
  const max = Number(await admin.getByLabel(/Máximo sin conexión/).inputValue())
  await warning.fill(String(max + 10))
  await expect(admin.getByText('Debe ser menor que el máximo sin conexión')).toBeVisible()
  await expect(admin.getByRole('button', { name: 'Guardar configuración' })).toBeDisabled()
  await admin.getByRole('button', { name: 'Descartar' }).click()
  await expect(admin.getByText('Sin cambios')).toBeVisible()
})
