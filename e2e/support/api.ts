import { type APIRequestContext, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { ADMIN_PASSWORD, ADMIN_USER, TEST_PASSWORD, unique } from './env'

/**
 * Prepara datos llamando al API como lo harían el panel y la app de los celulares, para que cada
 * prueba parta de lo que necesita sin depender de lo que haya en la base.
 */
export class Api {
  private readonly request: APIRequestContext
  readonly token: string

  private constructor(request: APIRequestContext, token: string) {
    this.request = request
    this.token = token
  }

  static async asAdmin(request: APIRequestContext) {
    return new Api(request, await login(request, ADMIN_USER, ADMIN_PASSWORD))
  }

  private auth(token = this.token) {
    return { Authorization: `Bearer ${token}` }
  }

  async post<T = Record<string, unknown>>(url: string, data: unknown, token = this.token): Promise<T> {
    const response = await this.request.post(url, { data, headers: this.auth(token) })
    expect(response.ok(), `${url}: ${response.status()} ${await response.text()}`).toBeTruthy()
    return (response.status() === 204 ? {} : await response.json()) as T
  }

  async get<T = Record<string, unknown>>(url: string): Promise<T> {
    const response = await this.request.get(url, { headers: this.auth() })
    expect(response.ok(), `${url}: ${response.status()}`).toBeTruthy()
    return (await response.json()) as T
  }

  async createUser(roles: string[], fullName = 'Usuario de prueba') {
    const username = unique('e2e')
    const user = await this.post<{ id: string }>('/api/v1/users', { username, fullName, password: TEST_PASSWORD, roles })
    return { id: user.id, username, fullName }
  }

  async createProduct(name = unique('Esfera e2e '), basePrice = '100.00') {
    const product = await this.post<{ id: string; presentations: { id: string }[] }>('/api/v1/products', { name, baseUnitCode: 'PIECE', basePrice })
    return { id: product.id, name, presentationId: product.presentations[0].id }
  }

  async openCashSession(): Promise<string> {
    const current = await this.request.get('/api/v1/cash-sessions/current', { headers: this.auth() })
    if (current.status() === 200) return ((await current.json()) as { id: string }).id
    return (await this.post<{ id: string }>('/api/v1/cash-sessions', { openingAmount: '500.00' })).id
  }

  /** Un celular registrado con un vendedor que inició sesión en él. */
  async device() {
    const cashier = await this.createUser(['CASHIER'], unique('Vendedor e2e '))
    const { code } = await this.post<{ code: string }>('/api/v1/devices/enrollment-codes', { deviceName: unique('Celular e2e ') })
    const deviceId = randomUUID()
    const reg = await this.request.post('/api/v1/devices/register', { data: { code, deviceId, platform: 'ANDROID', appVersion: '1.0.0' } })
    expect(reg.status()).toBe(201)
    const { deviceSecret, folioPrefix } = (await reg.json()) as { deviceSecret: string; folioPrefix: string }
    const app = await this.request.post('/api/v1/auth/login', {
      data: { username: cashier.username, password: TEST_PASSWORD },
      headers: { 'X-Device-Id': deviceId, 'X-Device-Secret': deviceSecret },
    })
    expect(app.ok()).toBeTruthy()
    const token = ((await app.json()) as { accessToken: string }).accessToken
    return new Device(this, token, cashier, folioPrefix)
  }
}

type Payment = { method: 'CASH'; amount: string; tendered: string } | { method: 'TRANSFER'; amount: string }

export class Device {
  private sequence = 0
  private folio = 0

  private readonly api: Api
  private readonly token: string
  readonly cashier: { id: string; username: string; fullName: string }
  readonly folioPrefix: string

  constructor(api: Api, token: string, cashier: { id: string; username: string; fullName: string }, folioPrefix: string) {
    this.api = api
    this.token = token
    this.cashier = cashier
    this.folioPrefix = folioPrefix
  }

  /** Sube una venta sin descuentos, como la mandaría la app al sincronizar. */
  async sell(sessionId: string, presentationId: string, quantity: number, unitPrice: string, payment: Payment) {
    const total = (Number(unitPrice) * quantity).toFixed(2)
    const folio = `${this.folioPrefix}-V${String(++this.folio).padStart(6, '0')}`
    const id = randomUUID()
    const pay =
      payment.method === 'CASH'
        ? { id: randomUUID(), method: 'CASH', amount: payment.amount, tenderedAmount: payment.tendered, changeAmount: (Number(payment.tendered) - Number(payment.amount)).toFixed(2) }
        : { id: randomUUID(), method: 'TRANSFER', amount: payment.amount, bankName: 'BBVA', reference: unique('REF') }
    const sale = {
      id,
      folio,
      cashSessionId: sessionId,
      createdAt: new Date().toISOString(),
      items: [
        {
          id: randomUUID(),
          lineNumber: 1,
          presentationId,
          quantity: String(quantity),
          originalUnitPrice: unitPrice,
          finalUnitPrice: unitPrice,
          discountAuthorizationId: null,
          lineTotal: total,
          discountAmount: '0.00',
          saleDiscountShare: '0.00',
          netLineTotal: total,
        },
      ],
      subtotal: total,
      itemDiscountTotal: '0.00',
      saleDiscountTotal: '0.00',
      total,
      payments: [pay],
      offlineElapsedMinutes: 0,
    }
    const operation = {
      id: randomUUID(),
      deviceSequence: ++this.sequence,
      userId: this.cashier.id,
      entityType: 'SALE',
      entityId: id,
      operationType: 'CREATE',
      schemaVersion: 1,
      payload: sale,
      deviceCreatedAt: new Date().toISOString(),
    }
    const result = await this.api.post<{ results: { status: string }[] }>('/api/v1/sync/operations', { operations: [operation] }, this.token)
    expect(result.results[0].status, JSON.stringify(result.results[0])).toBe('APPLIED')
    return { id, folio, total }
  }
}

async function login(request: APIRequestContext, username: string, password: string) {
  const response = await request.post('/api/v1/auth/login', { data: { username, password } })
  expect(response.ok(), `login ${username}: ${response.status()}`).toBeTruthy()
  return ((await response.json()) as { accessToken: string }).accessToken
}
