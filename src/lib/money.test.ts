import { money, moneyParts, parseAmount } from './money'

describe('money', () => {
  it('formatea importes en pesos con dos decimales', () => {
    expect(money('31940')).toBe('$31,940.00')
    expect(money('0.005')).toBe('$0.01')
    expect(money(null)).toBe('$0.00')
  })

  it('marca el signo solo cuando se pide o es negativo', () => {
    expect(money('500', { signed: true })).toBe('+$500.00')
    expect(money('-5000')).toBe('−$5,000.00')
    expect(money('0', { signed: true })).toBe('$0.00')
  })

  it('separa los centavos para mostrarlos en gris', () => {
    expect(moneyParts('1240.5')).toEqual(['$1,240', '.50'])
  })

  it('convierte lo escrito al texto que espera el API', () => {
    expect(parseAmount('$1,240.5')).toBe('1240.50')
    expect(parseAmount(' 2000 ')).toBe('2000.00')
    expect(parseAmount('12.345')).toBeNull()
    expect(parseAmount('-3')).toBeNull()
    expect(parseAmount('')).toBeNull()
  })
})
