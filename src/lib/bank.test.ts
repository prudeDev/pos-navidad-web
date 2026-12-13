import { describe, expect, it } from 'vitest'
import { bankAccountErrors, bankQrText, emptyBankAccount, groupDigits } from './bank'

describe('cuenta bancaria', () => {
  it('arma el texto del QR solo con lo que se llenó', () => {
    expect(bankQrText({ ...emptyBankAccount, bank: 'BBVA', clabe: '012345678901234567' })).toBe('Banco: BBVA\nCLABE: 012345678901234567')
    expect(bankQrText(emptyBankAccount)).toBe('')
  })

  it('valida la CLABE, la cuenta y la tarjeta', () => {
    expect(bankAccountErrors({ ...emptyBankAccount, clabe: '123', cardNumber: '4152313412345678' })).toEqual({ clabe: 'La CLABE tiene 18 dígitos' })
  })

  it('agrupa los dígitos de cuatro en cuatro', () => {
    expect(groupDigits('012345678901234567')).toBe('0123 4567 8901 2345 67')
  })
})
