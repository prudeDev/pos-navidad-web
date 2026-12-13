/** Cuenta a la que transfieren los clientes (parámetro `bank_account`). Todo es opcional. */
export type BankAccount = { bank: string; holder: string; clabe: string; accountNumber: string; cardNumber: string }

export const emptyBankAccount: BankAccount = { bank: '', holder: '', clabe: '', accountNumber: '', cardNumber: '' }

/** Agrupa de cuatro en cuatro para leerlo y dictarlo más fácil. */
export const groupDigits = (value: string) => value.replace(/(\d{4})(?=\d)/g, '$1 ')

/**
 * Texto del QR: al escanearlo con la cámara, el cliente ve los datos y puede copiar la CLABE.
 * Debe ser igual al de la app.
 */
export function bankQrText(a: BankAccount): string {
  return [
    a.bank && `Banco: ${a.bank}`,
    a.holder && `Titular: ${a.holder}`,
    a.clabe && `CLABE: ${a.clabe}`,
    a.accountNumber && `Cuenta: ${a.accountNumber}`,
    a.cardNumber && `Tarjeta: ${a.cardNumber}`,
  ]
    .filter(Boolean)
    .join('\n')
}

export function bankAccountErrors(a: BankAccount): Partial<Record<keyof BankAccount, string>> {
  const e: Partial<Record<keyof BankAccount, string>> = {}
  if (a.clabe && !/^\d{18}$/.test(a.clabe)) e.clabe = 'La CLABE tiene 18 dígitos'
  if (a.accountNumber && !/^\d{6,20}$/.test(a.accountNumber)) e.accountNumber = 'De 6 a 20 dígitos'
  if (a.cardNumber && !/^\d{16}$/.test(a.cardNumber)) e.cardNumber = 'La tarjeta tiene 16 dígitos'
  return e
}
