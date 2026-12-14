import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CalendarDays, CheckCircle2, ClipboardList, Pencil, Phone, Printer, Plus, RotateCcw, User, XCircle, PackagePlus } from 'lucide-react'
import { bookingService } from '@/services/bookings.service'
import { getProfitLoss } from '@/services/profit-loss.service'
import { useFormat } from '@/hooks/useFormat'
import { useInvalidate, useMenus } from '@/hooks/queries'
import { calcBookingTotals, localToday } from '@/lib/domain'
import { AppError } from '@/lib/axios'
import { Button, Field, Input, LinkButton, Modal, StatusBadge } from '@/components/ui'
import { CancelBookingModal } from './CancelBookingModal'
import type { Booking } from '@/types'

function Row({ k, v, strong }: { k: string; v: React.ReactNode; strong?: boolean }) {
  return <div className="flex items-center justify-between gap-3 py-1.5 text-sm"><span className="text-muted">{k}</span><span className={strong ? 'font-bold' : 'font-medium'}>{v}</span></div>
}

export function BookingDetailPanel({ booking: b, onChanged }: { booking: Booking; onChanged?: () => void }) {
  const { t } = useTranslation()
  const { money, num, date } = useFormat()
  const menus = useMenus()
  const invalidate = useInvalidate()
  const [payOpen, setPayOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [cancelOpen, setCancelOpen] = useState(false)
  // Actual attendance affects billing; Hawala always uses booked guestCount.
  const totals = calcBookingTotals(b)
  // Use the server's report so this booking profit agrees with Dashboard/Profit & Loss.
  const [eventYear, eventMonth] = b.eventDate.split('-').map(Number)
  const profitQ = useQuery({
    queryKey: ['profit-loss', b.tenantId, eventYear, eventMonth],
    queryFn: () => getProfitLoss(eventYear, eventMonth),
    enabled: b.status !== 'cancelled' && b.status !== 'draft',
    staleTime: 0,
  })
  const weddingProfit = profitQ.data?.bookings.find(
    (row) => row.reference === b.reference && row.eventDate === b.eventDate,
  )
  const menu = menus.data?.find((m) => m.id === b.menuId)
  const canceled = b.status === 'cancelled'
  // An event can be completed once it has started (not draft / cancelled / completed already).
  const canComplete = !canceled && b.status !== 'draft' && b.status !== 'completed' && b.eventDate <= localToday()
  const [doneOpen, setDoneOpen] = useState(false)
  const [actualGuests, setActualGuests] = useState('')

  const payM = useMutation({
    mutationFn: () => bookingService.addPayment(b.id, Number(amount), new Date().toISOString().slice(0, 10)),
    onSuccess: async () => { await invalidate('bookings', 'booking', 'profit-loss', 'dashboard'); toast.success(t('bookings.paymentRecorded')); setPayOpen(false); setAmount(''); onChanged?.() },
    onError: (e) => toast.error(e instanceof AppError && e.message === 'payment_too_large' ? t('bookings.paymentTooLarge') : t('errors.generic')),
  })
  const doneM = useMutation({
    mutationFn: () => bookingService.completeBooking(b.id, actualGuests === '' ? undefined : Number(actualGuests)),
    onSuccess: async () => { await invalidate('bookings', 'booking', 'profit-loss', 'dashboard'); toast.success(t('bookings.completedDone')); setDoneOpen(false); onChanged?.() },
    onError: (e) => toast.error(e instanceof AppError && e.message === 'not_started' ? t('bookings.notStarted') : t('errors.generic')),
  })
  const reopenM = useMutation({
    mutationFn: () => bookingService.reopenBooking(b.id),
    onSuccess: async () => { await invalidate('bookings', 'booking', 'profit-loss', 'dashboard'); toast.success(t('bookings.reopened')); onChanged?.() },
  })
  const payValid = Number(amount) > 0 && Number(amount) <= totals.remaining

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div><p className="text-xs text-muted">{t('bookings.reference')}</p><p className="font-bold ltr-isolate">{b.reference}</p></div>
        <StatusBadge status={b.status} />
      </div>
      <div className="rounded-lg border border-line p-3">
        <p className="mb-1 flex items-center gap-2 text-sm font-semibold"><User className="size-4 text-brand-600" />{t('bookings.clientInfo')}</p>
        <Row k={t('bookings.client')} v={b.clientName} />
        <Row k={t('common.phone')} v={<span className="flex items-center gap-1 ltr-isolate"><Phone className="size-3.5 text-brand-600" />{b.clientPhone}</span>} />
      </div>
      <div className="rounded-lg border border-line p-3">
        <p className="mb-1 flex items-center gap-2 text-sm font-semibold"><CalendarDays className="size-4 text-brand-600" />{t('bookings.eventDetails')}</p>
        <Row k={t('bookings.eventDate')} v={date(b.eventDate)} />
        <Row k={t('bookings.shift')} v={t(`shift.${b.shift}`)} />
        <Row k={t('bookings.eventType')} v={t(`eventTypes.${b.eventType}`)} />
        <Row k={t('bookings.guests')} v={num(b.guestCount)} />
        <Row k="تعداد واقعی مهمانان" v={b.actualGuestCount == null ? 'ثبت نشده' : num(b.actualGuestCount)} />

        <Row k={t('bookings.hall')} v={b.hallName} />
      </div>
      <div className="rounded-lg border border-line p-3">
        <p className="mb-1 flex items-center gap-2 text-sm font-semibold"><ClipboardList className="size-4 text-brand-600" />{t('bookings.menuServices')}</p>
        <Row k={t('bookings.menu')} v={menu?.name ?? '-'} />
        <Row k={t('bookings.foodPrice')} v={money(b.foodPricePerPerson)} />
        <Row k={t('bookings.photography')} v={money(b.photographyPrice)} />
        <Row k={t('bookings.decoration')} v={money(b.decorationPrice)} />
        {(b.salonTax ?? 0) > 0 && <Row k="مالیه سالون" v={money(b.salonTax ?? 0)} />}
        <Row k={t('bookings.serviceCharge')} v={money(b.serviceCharge)} />
        {b.otherCharges > 0 && <Row k={t('bookings.otherCharges')} v={money(b.otherCharges)} />}
        {b.discount > 0 && <Row k={t('bookings.discount')} v={`- ${money(b.discount)}`} />}
      </div>
      <div className="rounded-lg border border-line bg-slate-50 p-3">
        <p className="mb-1 text-sm font-semibold">{t('bookings.paymentSummary')}</p>
        <Row k={t('bookings.estimatedTotal')} v={money(totals.estimatedTotal)} strong />
        <Row k={t('bookings.advance')} v={<span className="text-emerald-600">{money(b.advancePaid)}</span>} />
        {canceled && (b.refundAmount ?? 0) > 0 && <Row k={t('bookings.refunded')} v={<span className="text-red-600">{money(b.refundAmount ?? 0)}</span>} />}
        {b.payments.map((p, i) => <Row key={i} k={`${t('bookings.payment')} · ${date(p.date)} · ${t('bookings.cash')}`} v={<span className="text-emerald-600">{money(p.amount)}</span>} />)}
        <Row k={t('bookings.remaining')} v={<span className={totals.remaining > 0 ? 'text-red-600' : 'text-emerald-600'}>{money(totals.remaining)}</span>} strong />
        <p className="mt-2 text-[11px] text-muted">{t('bookings.estimateNote')}</p>
      </div>
      {b.status === 'completed' && (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" data-testid="completed-banner">
          <span className="flex items-center gap-2"><CheckCircle2 className="size-4" />{t('bookings.completedOn', { date: b.completedAt ? date(b.completedAt.slice(0, 10)) : '-' })}</span>
          <Button variant="ghost" onClick={() => reopenM.mutate()} loading={reopenM.isPending}><RotateCcw className="size-4" />{t('bookings.reopen')}</Button>
        </div>)}
      {weddingProfit && (
        <div className="rounded-lg border border-line p-3" data-testid="booking-profit">
          <p className="mb-1 text-sm font-semibold">{t('profit.eventTitle')}</p>
          <Row k={t('profit.clientPays')} v={money(weddingProfit.bookedTotal)} />
          {weddingProfit.vendorShare > 0 && <Row k={`− ${t('profit.vendorShare')}${weddingProfit.vendorName ? ` (${weddingProfit.vendorName})` : ''}`} v={money(weddingProfit.vendorShare)} />}
          {(weddingProfit.decorationShare ?? 0) > 0 && <Row k="− سهم گل‌ساز (۵۰٪)" v={money(weddingProfit.decorationShare ?? 0)} />}
          <Row k={t('profit.eventRevenue')} v={money(weddingProfit.revenue)} strong />
          {weddingProfit.extras.filter((x) => x.amount > 0).map((x) => <Row key={x.label} k={`+ ${x.label}`} v={money(x.amount)} />)}
          <Row k={`− ${t('profit.foodServed')}${weddingProfit.foodIssued ? '' : ' *'}`} v={money(weddingProfit.foodCost)} />
          <Row k={`− ${t('profit.serviceToStaff')}${weddingProfit.completed ? '' : ' *'}`} v={money(weddingProfit.serviceCharge)} />
          <Row k={t('profit.eventProfit')} v={<span data-testid="event-profit" className={weddingProfit.profit < 0 ? 'text-red-600' : 'text-emerald-600'}>{money(weddingProfit.profit)}</span>} strong />
          {(!weddingProfit.foodIssued || !weddingProfit.completed) && <p className="mt-1 text-[11px] text-muted">* {t('profit.estimateHint2')}</p>}
        </div>
      )}
      {b.notes && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{b.notes}</p>}
      <div className="no-print flex flex-wrap gap-2">
        {!canceled && <LinkButton to={`/hotel/bookings/${b.id}/edit`} variant="secondary"><Pencil className="size-4" />{t('common.edit')}</LinkButton>}
        <Button variant="secondary" onClick={() => window.print()}><Printer className="size-4" />{t('common.print')}</Button>
        <Link to={`/hotel/bookings/${b.id}/hawala`} className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"><ClipboardList className="size-4" />{t('nav.hawala')}</Link>
        <Link to={`/hotel/bookings/${b.id}/hawala-report`} className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-3.5 py-2 text-sm font-medium text-ink hover:bg-slate-50"><Printer className="size-4" />Hawala Expenses & Profit Report</Link>
        {/* Additional warehouse issue during the wedding */}
{!canceled && b.status !== 'draft' && (
  <Link
    to={`/hotel/bookings/${b.id}/extra-issue`}
    className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-3.5 py-2 text-sm font-medium text-ink hover:bg-slate-50"
  >
    <PackagePlus className="size-4" />
    حواله اضافی گدام
  </Link>
)}
        {canComplete && <Button variant="success" onClick={() => setDoneOpen(true)} data-testid="complete-event"><CheckCircle2 className="size-4" />{t('bookings.markCompleted')}</Button>}
        {!canceled && totals.remaining > 0 && <Button variant="success" onClick={() => setPayOpen(true)}><Plus className="size-4" />{t('bookings.addPayment')}</Button>}
        {!canceled && b.status !== 'completed' && <Button variant="ghost" className="text-red-600" onClick={() => setCancelOpen(true)}><XCircle className="size-4" />{t('bookings.cancel')}</Button>}
      </div>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={t('bookings.addPayment')} footer={<><Button variant="secondary" onClick={() => setPayOpen(false)}>{t('common.cancel')}</Button><Button disabled={!payValid} loading={payM.isPending} onClick={() => payM.mutate()}>{t('common.save')}</Button></>}>
        <Field label={t('bookings.paymentAmount')} hint={`${t('bookings.remaining')}: ${money(totals.remaining)}`} error={amount && !payValid ? 'validation.paymentRange' : undefined}>
          <Input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus data-testid="pay-amount" />
        </Field>
        <p className="mt-2 text-xs text-muted">{t('bookings.paymentMethodCash')}</p>
      </Modal>
      <Modal open={doneOpen} onClose={() => setDoneOpen(false)} title={t('bookings.markCompleted')} footer={<><Button variant="secondary" onClick={() => setDoneOpen(false)}>{t('common.cancel')}</Button><Button loading={doneM.isPending} onClick={() => doneM.mutate()} data-testid="complete-confirm">{t('bookings.markCompleted')}</Button></>}>
        <p className="mb-3 text-sm text-muted">{t('bookings.completeHelp')}</p>
        <Field label={t('bookings.actualGuests')} hint={t('bookings.actualGuestsHint', { n: b.guestCount })}>
          <Input type="number" min={0} value={actualGuests} onChange={(e) => setActualGuests(e.target.value)} />
        </Field>
      </Modal>
      <CancelBookingModal booking={cancelOpen ? b : null} onClose={() => setCancelOpen(false)} onDone={() => onChanged?.()} />
    </div>
  )
}
