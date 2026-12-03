import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarRange } from 'lucide-react'
import { useFormat } from '@/hooks/useFormat'
import { formatShamsi, isoToShamsi, shamsiMonthDays, shamsiMonthName, shamsiToIso } from '@/lib/shamsi'
import { localToday } from '@/lib/domain'
import { Select } from '@/components/ui'

/**
 * Shows the Shamsi (Afghan solar) date of a Gregorian ISO date, and lets the user pick the date in Shamsi instead.
 * The value stays a Gregorian 'YYYY-MM-DD' string, so the database and API do not change.
 */
export function ShamsiDate({ value, onChange }: { value?: string; onChange: (iso: string) => void }) {
  const { t } = useTranslation()
  const { lang } = useFormat()
  const [open, setOpen] = useState(false)
  const now = isoToShamsi(localToday())!
  const cur = (value && isoToShamsi(value)) || now
  const days = shamsiMonthDays(cur.y, cur.m)
  const set = (y: number, m: number, d: number) => onChange(shamsiToIso(y, m, Math.min(d, shamsiMonthDays(y, m))))
  return (
    <div className="-mt-1 text-xs" data-testid="shamsi-date">
      <div className="flex flex-wrap items-center gap-2 text-muted">
        <CalendarRange className="size-3.5 text-brand-600" />
        <span>{t('calendar.shamsi')}: <strong data-testid="shamsi-text" className="text-slate-700">{value ? formatShamsi(value, lang) : '-'}</strong></span>
        <button type="button" className="text-brand-600 hover:underline" onClick={() => setOpen(!open)}>{open ? t('calendar.hidePicker') : t('calendar.pickShamsi')}</button>
      </div>
      {open && (
        <div className="mt-2 grid grid-cols-3 gap-2">
          <Select aria-label={t('calendar.day')} value={cur.d} onChange={(e) => set(cur.y, cur.m, Number(e.target.value))}>
            {Array.from({ length: days }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </Select>
          <Select aria-label={t('calendar.month')} value={cur.m} onChange={(e) => set(cur.y, Number(e.target.value), cur.d)}>
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{shamsiMonthName(i + 1, lang)}</option>)}
          </Select>
          <Select aria-label={t('calendar.year')} value={cur.y} onChange={(e) => set(Number(e.target.value), cur.m, cur.d)}>
            {Array.from({ length: 6 }, (_, i) => now.y + i - (cur.y < now.y ? now.y - cur.y : 0)).map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </div>)}
    </div>
  )
}
