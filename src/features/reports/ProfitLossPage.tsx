import { Fragment, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Printer, TrendingDown, TrendingUp } from 'lucide-react'
import { getProfitLoss } from '@/services/profit-loss.service'
import { useAuth } from '@/stores/auth.store'
import { useFormat } from '@/hooks/useFormat'
import { shortMonth } from '@/lib/formatters'
import { cn } from '@/lib/cn'
import { categoryLabel } from '@/features/expenses/ExpensePages'
import type { ReactNode } from 'react'
import { Button, PageHeader, QueryBoundary, SectionCard, Select } from '@/components/ui'

/**
 * ProfitLossPage  -  the full profit / loss report, with the rows behind every number.
 *
 *   per event:  profit = (event revenue + extra exchanges) - event expenses (food from stock + staff service charge)
 *               event revenue = what the client pays - the photographer/videographer share (50/50 by default)
 *   net profit  = sum of event profits - office expenses (typed expenses + salaries)  (+ external income)  (negative = LOSS)
 *   Stock that was only BOUGHT is shown as information; it becomes a cost when it is served at a booking.
 *
 * Pick Monthly or Yearly at the top. All numbers come from the server (or the demo calculation);
 * this page only displays them.
 */
export function ProfitLossPage() {
  const { t } = useTranslation()
  const { money, num, date, lang } = useFormat()
  const tenantId = useAuth((s) => s.user?.tenantId)
  const now = new Date()
  const [mode, setMode] = useState<'month' | 'year'>('month')
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)

  // Always re-fetch when the page opens, so a new expense or payment shows up straight away.
  const q = useQuery({
    queryKey: ['profit-loss', tenantId, year, mode === 'month' ? month : null],
    queryFn: () => getProfitLoss(year, mode === 'month' ? month : null),
    enabled: !!tenantId, staleTime: 0, refetchOnMount: 'always',
  })
  const r = q.data
  const years = Array.from({ length: 5 }, (_, i) => now.getFullYear() - i)
  const periodLabel = mode === 'year' ? t('profit.forYear', { year }) : t('profit.forMonth', { month: shortMonth(month - 1, lang), year })

  // Tables here are narrow cards, so no forced minimum width (the shared TableShell has one). Scrolls sideways only if it must.
  const TableShell = ({ children }: { children: ReactNode }) => <div className="overflow-x-auto"><table className="w-full border-collapse">{children}</table></div>
  // Last row of a table: the label spans every column but the last, the amount sits in the last one.
  const Total = ({ label, value, cols }: { label: string; value: number; cols: number }) => (
    <tr className="border-t-2 border-line bg-slate-50 font-semibold"><td className="td" colSpan={cols - 1}>{label}</td><td className="td whitespace-nowrap text-end">{money(value)}</td></tr>
  )
  const Empty = ({ cols }: { cols: number }) => <tr><td className="td text-muted" colSpan={cols}>{t('profit.noRows')}</td></tr>

  return (
    <>
      <PageHeader title={t('profit.pageTitle')} subtitle={t('profit.pageSubtitle')}
        actions={<Button variant="secondary" onClick={() => window.print()}><Printer className="size-4" />{t('common.print')}</Button>} />

      <div className="mb-5 flex flex-wrap items-center gap-2 print:hidden">
        <div className="inline-flex rounded-lg border border-line p-0.5 text-sm" role="tablist">
          {(['month', 'year'] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
              className={cn('rounded-md px-3 py-1.5', mode === k ? 'bg-brand-600 text-white' : 'text-muted hover:bg-slate-100')}>{t(k === 'month' ? 'profit.monthly' : 'profit.yearly')}</button>))}
        </div>
        <Select value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-28" aria-label={t('profit.year')}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</Select>
        {mode === 'month' && (
          <Select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="w-32" aria-label={t('profit.month')}>
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{shortMonth(i, lang)}</option>)}
          </Select>)}
      </div>

      <QueryBoundary queries={[q]}>
        {r && (
          <div className="space-y-5">
            {/* 1. The result */}
            <div className={cn('flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5', r.totals.isLoss ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700')}>
              <div className="flex items-center gap-3">
                {r.totals.isLoss ? <TrendingDown className="size-10" /> : <TrendingUp className="size-10" />}
                <div>
                  <p className="text-sm">{periodLabel}</p>
                  <p className="text-xs font-semibold uppercase">{r.totals.isLoss ? t('profit.loss') : t('profit.profit')}</p>
                  <p data-testid="pl-net" className="text-3xl font-bold">{money(Math.abs(r.totals.profit))}</p>
                </div>
              </div>
              <p className="max-w-xs text-xs">{t('profit.outstandingNote', { amount: money(r.totals.outstanding) })}</p>
            </div>

            {/* 2. How it adds up */}
            <SectionCard title={t('profit.howTitle')} subtitle={t('profit.formula')}>
              <table className="w-full text-sm" data-testid="pl-calc"><tbody>
                <tr><td className="py-1.5">{t('profit.bookingValue')}</td><td className="text-end">{money(r.totals.bookingRevenue)}</td></tr>
                <tr><td className="py-1.5 text-muted">− {t('profit.vendorShare')}</td><td className="text-end">{money(r.totals.vendorShare)}</td></tr>
                <tr className="border-t border-line"><td className="py-1.5">{t('profit.eventRevenue')}</td><td className="text-end">{money(r.totals.eventRevenue)}</td></tr>
                <tr><td className="py-1.5">+ {t('profit.extras')}</td><td className="text-end">{money(r.totals.extras)}</td></tr>
                <tr><td className="py-1.5 text-muted">− {t('profit.foodServed')}</td><td className="text-end">{money(r.totals.foodCost)}</td></tr>
                <tr><td className="py-1.5 text-muted">− {t('profit.serviceCharge')}</td><td className="text-end">{money(r.totals.serviceCharge)}</td></tr>
                <tr className="border-t border-line font-semibold"><td className="py-1.5">{t('profit.bookingsProfit')}</td><td className="text-end">{money(r.totals.eventsProfit)}</td></tr>
                <tr><td className="py-1.5 text-muted">− {t('profit.expenses')}</td><td className="text-end">{money(r.totals.expenses)}</td></tr>
                <tr><td className="py-1.5 text-muted">− {t('profit.salaries')}</td><td className="text-end">{money(r.totals.salaries)}</td></tr>
                {r.totals.externalIncome > 0 && <tr><td className="py-1.5">+ {t('profit.externalIncome')}</td><td className="text-end">{money(r.totals.externalIncome)}</td></tr>}
                <tr className={cn('border-t-2 border-line text-base font-bold', r.totals.isLoss ? 'text-red-600' : 'text-emerald-600')}><td className="py-2">{r.totals.isLoss ? t('profit.loss') : t('profit.profit')}</td><td className="text-end">{r.totals.isLoss ? '− ' : ''}{money(Math.abs(r.totals.profit))}</td></tr>
              </tbody></table>
            </SectionCard>

            {/* Partners: each one gets his % of the profit, or carries his % of the loss */}
            {r.partners.length > 0 && (
              <SectionCard title={t('profit.partnersTitle')} subtitle={t(r.totals.isLoss ? 'profit.partnersLossNote' : 'profit.partnersProfitNote')}>
                <TableShell>
                  <thead><tr><th className="th">{t('common.name')}</th><th className="th text-end">{t('partners.share')}</th><th className="th text-end">{t(r.totals.isLoss ? 'profit.lossShare' : 'profit.profitShare')}</th></tr></thead>
                  <tbody data-testid="pl-partners">
                    {r.partners.map((p) => (
                      <tr key={p.id} className="border-t border-line"><td className="td">{p.name}</td><td className="td text-end">{p.sharePercent}%</td>
                        <td className={cn('td text-end font-semibold', p.amount < 0 ? 'text-red-600' : 'text-emerald-700')}>{p.amount < 0 ? '− ' : ''}{money(Math.abs(p.amount))}</td></tr>))}
                    <tr className="border-t-2 border-line bg-slate-50 font-semibold"><td className="td" colSpan={2}>{t('profit.hotelKeeps')}</td><td className="td text-end">{r.totals.hotelShare < 0 ? '− ' : ''}{money(Math.abs(r.totals.hotelShare))}</td></tr>
                  </tbody>
                </TableShell>
              </SectionCard>)}

            {/* 3. Every booking: value, food from stock, what remains */}
            <SectionCard title={t('profit.perBooking')} subtitle={t('profit.perBookingNote')}>
              <TableShell>
                <thead><tr><th className="th">{t('bookings.reference')}</th><th className="th">{t('bookings.clientName')}</th><th className="th">{t('common.date')}</th><th className="th text-end">{t('profit.booked')}</th><th className="th text-end">{t('profit.vendorShare')}</th><th className="th text-end">{t('profit.extras')}</th><th className="th text-end">{t('profit.foodServed')}</th><th className="th text-end">{t('profit.serviceCharge')}</th><th className="th text-end">{t('profit.eventProfit')}</th></tr></thead>
                <tbody data-testid="pl-bookings">
                  {r.bookings.length === 0 ? <Empty cols={9} /> : r.bookings.map((b) => (
                    <Fragment key={b.reference}>
                      <tr className="border-t border-line align-top">
                        <td className="td ltr-isolate">{b.reference}{b.completed && <span className="ms-1 text-xs text-emerald-600">✓</span>}</td><td className="td">{b.clientName}</td><td className="td whitespace-nowrap">{date(b.eventDate)}</td>
                        <td className="td whitespace-nowrap text-end">{money(b.bookedTotal)}</td>
                        <td className="td whitespace-nowrap text-end">{money(b.vendorShare)}</td>
                        <td className="td whitespace-nowrap text-end">{money(b.extrasTotal)}</td>
                        <td className="td whitespace-nowrap text-end">{money(b.foodCost)}{!b.foodIssued && b.foodCost > 0 && <span className="ms-1 text-xs text-amber-600" title={t('profit.estimateHint')}>*</span>}</td>
                        <td className="td whitespace-nowrap text-end">{money(b.serviceCharge)}{!b.completed && b.serviceCharge > 0 && <span className="ms-1 text-xs text-amber-600" title={t('profit.estimateHint')}>*</span>}</td>
                        <td className={cn('td whitespace-nowrap text-end font-semibold', b.profit < 0 ? 'text-red-600' : 'text-emerald-700')}>{money(b.profit)}</td>
                      </tr>
                      {(b.foodItems.length > 0 || b.extras.some((x) => x.amount > 0)) && (
                        <tr><td className="td pt-0 text-xs text-muted" colSpan={9}>
                          {[...b.extras.filter((x) => x.amount > 0).map((x) => `${x.label} ${money(x.amount)}`), ...b.foodItems.map((f) => `${f.item} ${num(f.quantity)} ${f.unit} = ${money(f.cost)}`)].join(' · ')}
                        </td></tr>)}
                    </Fragment>))}
                  {r.bookings.length > 0 && (
                    <tr className="border-t-2 border-line bg-slate-50 font-semibold">
                      <td className="td" colSpan={3}>{t('profit.bookingsProfit')}</td>
                      <td className="td whitespace-nowrap text-end">{money(r.totals.bookingRevenue)}</td>
                      <td className="td whitespace-nowrap text-end">{money(r.totals.vendorShare)}</td>
                      <td className="td whitespace-nowrap text-end">{money(r.totals.extras)}</td>
                      <td className="td whitespace-nowrap text-end">{money(r.totals.foodCost)}</td>
                      <td className="td whitespace-nowrap text-end">{money(r.totals.serviceCharge)}</td>
                      <td data-testid="pl-bookings-sum" className="td whitespace-nowrap text-end">{money(r.totals.eventsProfit)}</td>
                    </tr>)}
                </tbody>
              </TableShell>
              <p className="mt-2 text-xs text-muted">* {t('profit.estimateHint')}</p>
              <p className="mt-1 text-xs text-muted">{t('profit.cashNote', { received: money(r.totals.received), outstanding: money(r.totals.outstanding) })}</p>
            </SectionCard>

            <div className="grid items-start gap-5 xl:grid-cols-2">
              <div className="space-y-5">
                <SectionCard title={t('profit.externalIncome')}>
                  <TableShell>
                    <thead><tr><th className="th">{t('income.source')}</th><th className="th">{t('profit.count')}</th><th className="th text-end">{t('common.amount')}</th></tr></thead>
                    <tbody>
                      {r.externalIncome.length === 0 ? <Empty cols={3} /> : r.externalIncome.map((x) => (
                        <tr key={x.source} className="border-t border-line"><td className="td">{t(`incomeSource.${x.source}`, { defaultValue: x.source })}</td><td className="td">{num(x.count)}</td><td className="td whitespace-nowrap text-end font-medium">{money(x.amount)}</td></tr>))}
                      <Total cols={3} label={t('profit.externalIncome')} value={r.totals.externalIncome} />
                    </tbody>
                  </TableShell>
                </SectionCard>
                <SectionCard title={t('profit.salaries')} subtitle={t('profit.salariesNote')}>
                  <TableShell>
                    <thead><tr><th className="th">{t('profit.employee')}</th><th className="th">{t('profit.months')}</th><th className="th text-end">{t('common.amount')}</th></tr></thead>
                    <tbody>
                      {r.salaries.length === 0 ? <Empty cols={3} /> : r.salaries.map((s) => <tr key={s.employee} className="border-t border-line"><td className="td">{s.employee}</td><td className="td">{num(s.months)}</td><td className="td whitespace-nowrap text-end font-medium">{money(s.amount)}</td></tr>)}
                      <Total cols={3} label={t('profit.salaries')} value={r.totals.salaries} />
                    </tbody>
                  </TableShell>
                </SectionCard>
                <SectionCard title={t('profit.stock')} subtitle={t('profit.stockNote')}>
                  <TableShell>
                    <thead><tr><th className="th">{t('profit.item')}</th><th className="th">{t('profit.quantity')}</th><th className="th text-end">{t('common.amount')}</th></tr></thead>
                    <tbody>
                      {r.stockPurchases.length === 0 ? <Empty cols={3} /> : r.stockPurchases.map((s) => <tr key={s.item} className="border-t border-line"><td className="td">{s.item}</td><td className="td whitespace-nowrap">{num(s.quantity)} {s.unit}</td><td className="td whitespace-nowrap text-end font-medium">{money(s.amount)}</td></tr>)}
                      <Total cols={3} label={t('profit.stock')} value={r.totals.stockPurchased} />
                    </tbody>
                  </TableShell>
                </SectionCard>
              </div>

              {/* 4. Cost details */}
              <div className="space-y-5">
                <SectionCard title={t('profit.expenses')} subtitle={t('profit.expensesNote')}>
                  {r.expensesByCategory.length === 0 ? <p className="text-sm text-muted">{t('profit.noRows')}</p> : (
                    <div className="divide-y divide-line">
                      {r.expensesByCategory.map((c) => (
                        <details key={c.category} className="group py-2">
                          <summary className="flex cursor-pointer list-none items-center justify-between text-sm"><span className="font-medium">{categoryLabel(t, c.category)} <span className="text-xs text-muted">({c.entries.length})</span></span><span className="font-medium">{money(c.amount)}</span></summary>
                          <ul className="mt-2 space-y-1 ps-3 text-xs text-muted">
                            {c.entries.map((e, i) => <li key={i} className="flex justify-between gap-3"><span>{date(e.date)} · {e.description}</span><span>{money(e.amount)}</span></li>)}
                          </ul>
                        </details>))}
                    </div>)}
                  <div className="mt-2 flex justify-between border-t-2 border-line pt-2 text-sm font-semibold"><span>{t('profit.expenses')}</span><span>{money(r.totals.expenses)}</span></div>
                </SectionCard>
              </div>
            </div>
          </div>)}
      </QueryBoundary>
    </>
  )
}
