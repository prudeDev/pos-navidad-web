import { describe, expect, test } from 'vitest'
import { scrub, stripQuery } from './scrub'

describe('Sentry sin datos sensibles', () => {
  test('filtra en cualquier nivel', () => {
    expect(scrub({ currentPassword: 'x', supervisorPin: '1', rows: [{ reference: 'R', amount: 1 }], user: { username: 'ana', id: 'u' } })).toEqual({
      currentPassword: '[filtrado]',
      supervisorPin: '[filtrado]',
      rows: [{ reference: '[filtrado]', amount: 1 }],
      user: { username: '[filtrado]', id: 'u' },
    })
  })
  test('quita query y hash', () => expect(stripQuery('https://panel/ventas?folio=A01#x')).toBe('https://panel/ventas'))
})
