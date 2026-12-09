import { addDays, ago, businessDay, daysToChristmasEve, elapsedClock, longDate, shortDate, weekdayLabel } from './dates'

describe('dates', () => {
  it('usa el día de negocio de la Ciudad de México', () => {
    // 05:30 UTC del 5 de diciembre todavía es 4 de diciembre en México.
    expect(businessDay(new Date('2026-12-05T05:30:00Z'))).toBe('2026-12-04')
    expect(businessDay(new Date('2026-12-05T06:30:00Z'))).toBe('2026-12-05')
  })

  it('suma días sin saltos por zona horaria', () => {
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('nombra el día de la semana', () => {
    expect(weekdayLabel('2026-12-04')).toBe('VIE')
  })

  it('describe hace cuánto pasó algo', () => {
    const now = Date.parse('2026-12-04T18:00:00Z')
    expect(ago('2026-12-04T17:57:00Z', now)).toBe('hace 3 min')
    expect(ago('2026-12-04T15:19:00Z', now)).toBe('hace 2 h 41 min')
    expect(ago(null, now)).toBe('sin registro')
  })
})

describe('daysToChristmasEve', () => {
  it('cuenta los días hasta el 24 y pasa al año siguiente después', () => {
    expect(daysToChristmasEve('2026-12-08')).toBe(16)
    expect(daysToChristmasEve('2026-12-24')).toBe(0)
    expect(daysToChristmasEve('2026-12-25')).toBe(364)
  })
})

describe('longDate y elapsedClock', () => {
  it('escribe la fecha larga en la hora de México', () => {
    expect(longDate(new Date('2026-12-08T18:00:00Z'))).toBe('Martes 8 de diciembre')
  })
  it('cuenta horas, minutos y segundos desde la apertura', () => {
    const from = '2026-12-08T06:26:00Z'
    expect(elapsedClock(from, Date.parse('2026-12-08T19:57:47Z'))).toBe('13:31:47')
    expect(elapsedClock(from, Date.parse('2026-12-08T06:00:00Z'))).toBe('00:00:00')
  })
})

describe('shortDate', () => {
  test('fecha corta en la hora del negocio', () => {
    expect(shortDate('2026-12-08T14:00:00Z')).toBe('8 dic 2026')
    // 00:30 UTC del 9 es todavía 8 de diciembre en la Ciudad de México
    expect(shortDate('2026-12-09T00:30:00Z')).toBe('8 dic 2026')
    expect(shortDate(null)).toBe('—')
  })
})
