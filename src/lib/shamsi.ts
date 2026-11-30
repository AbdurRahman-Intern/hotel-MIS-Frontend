/**
 * Shamsi (Solar Hijri, the Afghan calendar) <-> Gregorian (Miladi) conversion.
 * Dates are STORED as Gregorian 'YYYY-MM-DD' everywhere (database, API); Shamsi is only for display and entry.
 * The maths uses the browser's built-in Persian calendar (Intl), so there is no dependency and no table to maintain.
 */
export type Ymd = { y: number; m: number; d: number }

// The browser's own calendar data (ICU "persian" calendar) does the maths, so there is no table to keep right.
const FMT = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' })

/** Gregorian -> Shamsi. */
export function toShamsi(gy: number, gm: number, gd: number): Ymd {
  const parts = FMT.formatToParts(new Date(Date.UTC(gy, gm - 1, gd, 12)))
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  // With the persian calendar the "year" part is the Shamsi year (the era part is separate).
  return { y: get('year') || get('relatedYear'), m: get('month'), d: get('day') }
}

/** Shamsi -> Gregorian. Starts from a close guess and walks day by day until the Shamsi date matches. */
export function fromShamsi(jy: number, jm: number, jd: number): Ymd {
  const guess = Date.UTC(jy + 621, 2, 21) + ((jm - 1) * 30.4 + jd - 1) * 864e5
  for (let off = -6; off <= 6; off += 1) {
    const dt = new Date(guess + off * 864e5)
    const s = toShamsi(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
    if (s.y === jy && s.m === jm && s.d === jd) return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() }
  }
  throw new Error('invalid Shamsi date')
}

/** Days in a Shamsi month (1-6: 31, 7-11: 30, 12: 29 or 30 in a leap year). */
export const shamsiMonthDays = (jy: number, jm: number) => {
  if (jm <= 6) return 31
  if (jm <= 11) return 30
  const first = fromShamsi(jy + 1, 1, 1); const last = new Date(Date.UTC(first.y, first.m - 1, first.d) - 864e5)
  return toShamsi(last.getUTCFullYear(), last.getUTCMonth() + 1, last.getUTCDate()).d
}

export const isoToShamsi = (iso: string): Ymd | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? toShamsi(+m[1], +m[2], +m[3]) : null
}
export const shamsiToIso = (jy: number, jm: number, jd: number): string => {
  const g = fromShamsi(jy, jm, jd); return `${g.y}-${String(g.m).padStart(2, '0')}-${String(g.d).padStart(2, '0')}`
}

/** Afghan month names. */
export const SHAMSI_MONTHS_FA = ['حمل', 'ثور', 'جوزا', 'سرطان', 'اسد', 'سنبله', 'میزان', 'عقرب', 'قوس', 'جدی', 'دلو', 'حوت']
export const SHAMSI_MONTHS_EN = ['Hamal', 'Sawr', 'Jawza', 'Saratan', 'Asad', 'Sunbula', 'Mizan', 'Aqrab', 'Qaws', 'Jadi', 'Dalw', 'Hut']
export const shamsiMonthName = (jm: number, lang: string) => (lang === 'fa-AF' ? SHAMSI_MONTHS_FA : SHAMSI_MONTHS_EN)[jm - 1]
/** e.g. "9 قوس 1405" / "9 Qaws 1405". */
export const formatShamsi = (iso: string, lang: string): string => {
  const s = isoToShamsi(iso); return s ? `${s.d} ${shamsiMonthName(s.m, lang)} ${s.y}` : ''
}
