import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addMonths, format, getDaysInMonth, getDay, parseISO } from 'date-fns'
import { useBookings } from '@/hooks/queries'
import { useFormat } from '@/hooks/useFormat'
import { Card, DirIcon, IconButton, PageHeader, QueryBoundary } from '@/components/ui'
import { cn } from '@/lib/cn'
import { formatMonth } from '@/lib/formatters'
import { fromShamsi, isoToShamsi, shamsiMonthDays, shamsiMonthName } from '@/lib/shamsi'
import { localToday } from '@/lib/domain'

const tone: Record<string, string> = { confirmed: 'bg-emerald-100 text-emerald-800', pending: 'bg-amber-100 text-amber-800', completed: 'bg-blue-100 text-blue-800', draft: 'bg-slate-100 text-slate-600' }

export function CalendarPage() {
  const { t } = useTranslation()
  const { lang } = useFormat()
  const q = useBookings()
  // Two views of the same bookings: Gregorian (Miladi) or Shamsi (Afghan solar). Dates are stored Gregorian either way.
  const [cal, setCal] = useState<'gregorian' | 'shamsi'>(() => { try { return localStorage.getItem('calendarMode') === 'shamsi' ? 'shamsi' : 'gregorian' } catch { return 'gregorian' } })
  const pick = (c: 'gregorian' | 'shamsi') => { setCal(c); try { localStorage.setItem('calendarMode', c) } catch { /* ignore */ } }
  const [cursor, setCursor] = useState(() => new Date())
  const [sCursor, setSCursor] = useState(() => { const s = isoToShamsi(localToday())!; return { y: s.y, m: s.m } })
  const pad = (n: number) => String(n).padStart(2, '0')
  const iso = (g: { y: number; m: number; d: number }) => `${g.y}-${pad(g.m)}-${pad(g.d)}`

  // Every cell is {iso: the Gregorian date, main: number shown big, sub: the other calendar's day number}
  type Cell = { iso: string; main: number; sub: string } | null
  let cells: Cell[]; let title: string
  if (cal === 'shamsi') {
    const g1 = fromShamsi(sCursor.y, sCursor.m, 1)
    const first = (new Date(Date.UTC(g1.y, g1.m - 1, g1.d)).getUTCDay() + 1) % 7 // week starts on Saturday
    const n = shamsiMonthDays(sCursor.y, sCursor.m)
    cells = Array.from({ length: first + n }, (_, i) => {
      if (i < first) return null
      const d = i - first + 1; const g = fromShamsi(sCursor.y, sCursor.m, d)
      return { iso: iso(g), main: d, sub: String(g.d) }
    })
    title = `${shamsiMonthName(sCursor.m, lang)} ${sCursor.y}`
  } else {
    const ym = format(cursor, 'yyyy-MM'); const first = getDay(parseISO(`${ym}-01`)); const n = getDaysInMonth(cursor)
    cells = Array.from({ length: first + n }, (_, i) => {
      if (i < first) return null
      const d = i - first + 1; const s = isoToShamsi(`${ym}-${pad(d)}`)!
      return { iso: `${ym}-${pad(d)}`, main: d, sub: String(s.d) }
    })
    title = formatMonth(ym, lang)
  }
  // The Shamsi name of the Gregorian month (and vice versa) as a hint under the title.
  const firstCell = cells.find(Boolean); const lastCell = [...cells].reverse().find(Boolean)
  const altTitle = (() => {
    if (!firstCell || !lastCell) return ''
    if (cal === 'shamsi') return `${formatMonth(firstCell.iso.slice(0, 7), lang)}${firstCell.iso.slice(0, 7) !== lastCell.iso.slice(0, 7) ? ' – ' + formatMonth(lastCell.iso.slice(0, 7), lang) : ''}`
    const a = isoToShamsi(firstCell.iso)!; const b = isoToShamsi(lastCell.iso)!
    return `${shamsiMonthName(a.m, lang)} ${a.y}${a.m !== b.m ? ' – ' + shamsiMonthName(b.m, lang) + ' ' + b.y : ''}`
  })()
  const step = (dir: number) => {
    if (cal === 'gregorian') setCursor(addMonths(cursor, dir))
    else setSCursor((c) => { const m = c.m + dir; return m < 1 ? { y: c.y - 1, m: 12 } : m > 12 ? { y: c.y + 1, m: 1 } : { y: c.y, m } })
  }
  const byDay = (isoDate: string) => (q.data ?? []).filter((b) => b.status !== 'cancelled' && b.eventDate === isoDate)
  // Sunday-first for Gregorian, Saturday-first for Shamsi (the Afghan week).
  const wd = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(lang === 'fa-AF' ? 'fa-AF' : 'en-US', { weekday: 'short' }).format(new Date(2026, 0, (cal === 'shamsi' ? 3 : 4) + i)))
  return (
    <>
      <PageHeader title={t('nav.calendar')} subtitle={t('bookings.calendarHint')} breadcrumbs={[{ label: t('nav.bookings'), to: '/hotel/bookings' }, { label: t('nav.calendar') }]}
        actions={<div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-line p-0.5 text-sm" role="tablist">
            {(['gregorian', 'shamsi'] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={cal === k} onClick={() => pick(k)} className={cn('rounded-md px-3 py-1', cal === k ? 'bg-brand-600 text-white' : 'text-muted hover:bg-slate-100')}>{t(`calendar.${k}`)}</button>))}
          </div>
          <IconButton label={t('common.previous')} onClick={() => step(-1)}><DirIcon icon={ChevronLeft} className="size-5" /></IconButton>
          <span className="min-w-40 text-center"><span data-testid="cal-title" className="block font-semibold">{title}</span><span className="block text-xs text-muted">{altTitle}</span></span>
          <IconButton label={t('common.next')} onClick={() => step(1)}><DirIcon icon={ChevronRight} className="size-5" /></IconButton></div>} />
      <QueryBoundary queries={[q]}>
        <Card className="overflow-x-auto p-2">
          <div className="grid min-w-[640px] grid-cols-7 gap-px rounded-lg bg-line">
            {wd.map((d) => <div key={d} className="bg-slate-50 px-2 py-2 text-center text-xs font-semibold text-muted">{d}</div>)}
            {cells.map((c, i) => (
              <div key={i} className={cn('min-h-24 bg-white p-1.5', c === null && 'bg-slate-50/50', c?.iso === localToday() && 'ring-2 ring-inset ring-brand-500')}>
                {c && <>
                  <p className="mb-1 flex items-baseline justify-between text-xs"><span className="font-semibold text-slate-700">{c.main}</span><span className="text-[10px] text-muted">{c.sub}</span></p>
                  <div className="space-y-1">{byDay(c.iso).map((b) => <Link key={b.id} to={`/hotel/bookings/${b.id}`} className={cn('block truncate rounded px-1.5 py-0.5 text-[11px] font-medium', tone[b.status])} title={`${b.clientName} · ${b.hallName}`}>{t(`shift.${b.shift}`)} · {b.clientName}</Link>)}</div></>}
              </div>))}
          </div>
        </Card>
      </QueryBoundary>
    </>
  )
}
