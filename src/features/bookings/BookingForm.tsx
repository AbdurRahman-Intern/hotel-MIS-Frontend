import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { CheckCircle2, AlertTriangle, ArrowLeft, Info, Plus, Trash2 } from 'lucide-react'
import { bookingService, type BookingInput } from '@/services/bookings.service'
import { AppError } from '@/lib/axios'
import { useBookings, useHalls, useInvalidate, useItems, useMenus } from '@/hooks/queries'
import { useFormat } from '@/hooks/useFormat'
import { useAuth } from '@/stores/auth.store'
import { ShamsiDate } from '@/components/ShamsiDate'
import { buildRequisition, calcBookingTotals, localToday, menuCost, round2, sum } from '@/lib/domain'
import { DEFAULT_VENDOR_PERCENT, defaultExtras, vendorShare as vendorPart } from '@/lib/event-profit'
import { useOwnHotel } from '@/hooks/useOwnHotel'
import { Button, DirIcon, ErrorState, Field, Input, PageHeader, QueryBoundary, SectionCard, Select, Textarea, Card } from '@/components/ui'
import { MenuFormModal } from '@/features/menus/MenuFormModal'
import type { BookingStatus, Menu } from '@/types'

const num = (min = 0) => z.number('validation.number').min(min, 'validation.nonNegative')
const schema = z.object({
  clientName: z.string().trim().min(2, 'validation.required'),
  clientPhone: z.string().trim().min(7, 'validation.phone'),
  eventType: z.enum(['Wedding', 'Engagement', 'Reception', 'Birthday', 'Corporate', 'Other']),
  eventDate: z.string().min(1, 'validation.required'),
  shift: z.enum(['Day', 'Night']),
  guestCount: z.number('validation.number').int('validation.integer').min(1, 'validation.guestMin'),
  actualGuestCount: z.number().int('validation.integer').min(0, 'validation.nonNegative').nullable(),
  hallName: z.string().min(1, 'validation.required'),
  menuId: z.string().min(1, 'validation.required'),
  foodPricePerPerson: num(), photographyPrice: num(), decorationPrice: num(), serviceCharge: num(), otherCharges: num(), salonTax: num(), discount: num(), advancePaid: num(),
  notes: z.string().max(500, 'validation.maxNotes'),
  status: z.enum(['draft', 'pending', 'confirmed', 'completed', 'cancelled']),
}).refine(
  (v) => {
    const billingGuests =
      v.actualGuestCount ?? v.guestCount

    return v.advancePaid <= calcBookingTotals({
      ...v,
      guestCount: billingGuests,
      payments: [],
    }).estimatedTotal
  },
  {
    path: ['advancePaid'],
    message: 'validation.advanceTooHigh',
  }
)


// Form values inferred from the complete Zod schema.
type Values = z.infer<typeof schema>

export function BookingForm() {
  const { id } = useParams()
  const editing = !!id
  const { t } = useTranslation()
  const { money } = useFormat()
  const navigate = useNavigate()
  const invalidate = useInvalidate()
  const tenantId = useAuth((s) => s.user?.tenantId)
  const menus = useMenus()
  const halls = useHalls()
  const all = useBookings()
  const hotel = useOwnHotel()
  // "Extra exchanges" of this event (hall rent, other charges ...) and the photographer / videographer who gets his share.
  const [extras, setExtras] = useState<{ label: string; amount: number }[]>(defaultExtras())
  const [vendorName, setVendorName] = useState('')
  const existing = useQuery({ queryKey: ['booking', tenantId, id], queryFn: () => bookingService.getBooking(id!), enabled: editing && !!tenantId })

  const { register, handleSubmit, control, setValue, setError, reset, formState: { errors } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { clientName: '', clientPhone: '', eventType: 'Wedding', eventDate: '', shift: 'Day', guestCount: 100,   actualGuestCount: null, hallName: '', menuId: '', foodPricePerPerson: 0, photographyPrice: 0, decorationPrice: 0, serviceCharge: 0, otherCharges: 0, salonTax: 0, discount: 0, advancePaid: 0, notes: '', status: 'confirmed' },
  })
  // Percentage selection is a UI convenience. The existing API saves
  // the calculated amount in `serviceCharge` (no schema change required).
  const [serviceRate, setServiceRate] = useState<5 | 7 | null>(null)
  const loaded = useRef(false)
  useEffect(() => {
    if (!existing.data || loaded.current) return
    loaded.current = true
    setExtras(existing.data.extras?.length ? existing.data.extras.map((x) => ({ label: x.label, amount: x.amount })) : [])
    setVendorName(existing.data.vendorName ?? '')
    reset({
      ...existing.data,
      actualGuestCount: existing.data.actualGuestCount ?? null,
      // old bookings can have empty (null) text fields; the form needs strings
      notes: existing.data.notes ?? '',
      menuId: existing.data.menuId ?? '',
    })

    // Restore the selected percentage when the saved charge exactly matches
    // a 5% or 7% charge. Preserve any pre-existing custom service amount.
    const guests = existing.data.actualGuestCount ?? existing.data.guestCount
    const base = guests * existing.data.foodPricePerPerson
    const charge = existing.data.serviceCharge
    const chargeFor = (rate: 5 | 7) => Math.round(base * rate) / 100
    if (base > 0 && Math.abs(charge - chargeFor(5)) < 0.005) {
      setServiceRate(5)
    } else if (base > 0 && Math.abs(charge - chargeFor(7)) < 0.005) {
      setServiceRate(7)
    }
  }, [existing.data, reset])

  const w = useWatch({ control })
  const safe = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : 0)
  const billingGuests = editing && w.actualGuestCount != null
    ? safe(w.actualGuestCount)
    : safe(w.guestCount)
  const foodBase = billingGuests * safe(w.foodPricePerPerson)
  const chargeFor = (rate: 5 | 7) => Math.round(foodBase * rate) / 100

  // When the number of billing guests or price changes, recalculate the
  // percentage charge automatically. Hawala still uses guestCount alone.
  useEffect(() => {
    if (serviceRate === null) return
    const nextCharge = Math.round(foodBase * serviceRate) / 100
    setValue('serviceCharge', nextCharge, {
      shouldValidate: true,
      shouldDirty: true,
    })
  }, [serviceRate, foodBase, setValue])

  const selectServiceRate = (rate: 5 | 7) => {
    setServiceRate(rate)
    setValue('serviceCharge', chargeFor(rate), {
      shouldValidate: true,
      shouldDirty: true,
    })
  }

  const totals = calcBookingTotals({ guestCount: billingGuests, foodPricePerPerson: safe(w.foodPricePerPerson), photographyPrice: safe(w.photographyPrice), decorationPrice: safe(w.decorationPrice), serviceCharge: safe(w.serviceCharge), otherCharges: safe(w.otherCharges), salonTax: safe(w.salonTax), discount: safe(w.discount), advancePaid: safe(w.advancePaid), payments: existing.data?.payments })
  const menu = menus.data?.find((m) => m.id === w.menuId)
  const stockItems = useItems()
  // Food cost at today's stock prices = guests x (recipe cost per person). Profit = what the client pays - that cost.
  const stockCost = menu ? safe(w.guestCount) * menuCost(menu.ingredients, stockItems.data ?? []) : 0
  // Profit of this event, estimated while typing (same rules as the report): revenue without the vendor's share + extras - food - service charge to staff.
  const vendorPct = hotel.data?.vendorSharePercent ?? DEFAULT_VENDOR_PERCENT
  const vendorMoney = vendorPart(safe(w.photographyPrice), vendorPct)
  const flowerVendorMoney = round2(safe(w.decorationPrice) * 0.50)
  const extrasTotal = round2(sum(extras.map((x) => (Number.isFinite(x.amount) ? x.amount : 0))))
  const estProfit = round2(totals.estimatedTotal - vendorMoney - flowerVendorMoney + extrasTotal - stockCost)
  // Salaries/service distributions are already represented in Extra Expenses Hawala.
  // The exact items that will be taken from stock for this menu and guest count.
  const reqLines = menu ? buildRequisition(menu, safe(w.guestCount), stockItems.data ?? []) : []
  // Menu dialog opened from this form: a brand-new menu, or a copy customised for this customer.
  const [menuDlg, setMenuDlg] = useState<{ nonce: number; custom: boolean } | null>(null)
  // A menu saved from the dialog is selected as soon as it shows up in the menu list (the list refetches first).
  const [pendingMenu, setPendingMenu] = useState<Menu | null>(null)
  const pickMenu = (mm: Menu) => setPendingMenu(mm)
  useEffect(() => {
    if (pendingMenu && menus.data?.some((x) => x.id === pendingMenu.id)) {
      setValue('menuId', pendingMenu.id, { shouldValidate: true }); setValue('foodPricePerPerson', pendingMenu.pricePerPerson, { shouldValidate: true }); setPendingMenu(null)
    }
  }, [pendingMenu, menus.data, setValue])

  const avail = useQuery({
    queryKey: ['hall-availability', tenantId, w.hallName, w.eventDate, w.shift, id, all.dataUpdatedAt],
    queryFn: () => bookingService.isHallAvailable(w.hallName!, w.eventDate!, w.shift!, id),
    enabled: !!tenantId && !!w.hallName && !!w.eventDate && !!w.shift,
  })

  const m = useMutation({
    mutationFn: (v: Values) => {
      // Actual attendance is not sent when registering a new booking.
      const { actualGuestCount, ...bookingFields } = v
      const input: BookingInput = {
        ...bookingFields,
        payments: existing.data?.payments ?? [],
        extras: extras.filter((x) => x.label.trim()).map((x) => ({ label: x.label.trim(), amount: Number.isFinite(x.amount) ? x.amount : 0 })),
        vendorName: vendorName.trim() || null,
        ...(editing ? { actualGuestCount } : {}),
      }

      return editing
        ? bookingService.updateBooking(id!, input)
        : bookingService.createBooking(input)
    },
    onSuccess: async (b, v) => {
      await invalidate('bookings', 'booking', 'items', 'movements')
      toast.success(t(editing ? 'bookings.updated' : v.status === 'draft' ? 'bookings.draftSaved' : 'bookings.created'))
      // The stock for the menu is taken automatically; tell the user what happened.
      if (b.requisition?.status === 'issued') toast.info(t('profit.stockTaken'))
      else if (b.requisition?.status === 'shortage') toast.warning(t('profit.stockShortage', { list: b.requisition.shortages.map((x) => `${x.name} (${x.required} ${x.unit})`).join(', ') }))
      navigate(goHawala.current ? `/hotel/bookings/${b.id}/hawala` : `/hotel/bookings/${b.id}`)
    },
    onError: (e) => {
      if (e instanceof AppError && e.message === 'hall_taken') setError('hallName', { message: 'validation.hallTaken' })
      else if (e instanceof AppError && e.message === 'past_date') setError('eventDate', { message: 'validation.pastDate' })
      else if (e instanceof AppError && e.code === 'validation') {
        // Show what the SERVER refused (e.g. "event not started yet") instead of a silent generic error.
        const known = Object.keys(schema.shape)
        let first = e.message
        for (const [key, msgs] of Object.entries(e.fields ?? {})) {
          const msg = msgs?.[0]
          if (!msg) continue
          first = first === e.message ? msg : first
          if (known.includes(key)) setError(key as keyof Values, { message: msg })
        }
        toast.error(first)
      } else toast.error(e instanceof AppError && e.code === 'server' && e.message ? e.message : t('errors.generic'))
    },
  })
  const goHawala = useRef(false)
  // No booking in the past. When EDITING an old booking, its own date stays allowed (only a changed date is checked).
  const pastDate = (d?: string) => !!d && d < localToday() && !(editing && existing.data?.eventDate === d)
  const submit = (status: BookingStatus, hawala = false) => handleSubmit((v) => {
    if (pastDate(v.eventDate)) { setError('eventDate', { message: 'validation.pastDate' }); return }
    if (avail.data === false) { setError('hallName', { message: 'validation.hallTaken' }); return }
    goHawala.current = hawala; m.mutate({ ...v, status }) })()

  const field = (name: keyof Values, label: string, required = true, extra?: { number?: boolean; hint?: string; date?: boolean; min?: string }) => (
    <Field label={label} required={required} error={errors[name]?.message as string | undefined} hint={extra?.hint}>
      <Input type={extra?.number ? 'number' : extra?.date ? 'date' : 'text'} min={extra?.number ? 0 : extra?.min} step={extra?.number ? 'any' : undefined} {...register(name, extra?.number ? { valueAsNumber: true } : undefined)} />
    </Field>
  )

  return (
    <>
      <PageHeader title={t(editing ? 'bookings.edit' : 'bookings.new')} subtitle={t('bookings.newSubtitle')} breadcrumbs={[{ label: t('nav.bookings'), to: '/hotel/bookings' }, { label: t(editing ? 'bookings.edit' : 'bookings.new') }]}
        actions={<Button variant="secondary" onClick={() => navigate(-1)}><DirIcon icon={ArrowLeft} className="size-4" />{t('common.back')}</Button>} />
      <QueryBoundary queries={editing ? [menus, halls, existing] : [menus, halls]}>
        {editing && existing.data?.status === 'cancelled' ? <Card><ErrorState error={new AppError('forbidden', 'cancelled')} /></Card> : (
          <form onSubmit={(e) => e.preventDefault()} noValidate className="grid gap-5 xl:grid-cols-[1fr_1fr_22rem]">
            <div className="xl:col-span-3 grid gap-4 md:grid-cols-3">
              <div className="card flex items-center gap-3 p-4">
                {!w.hallName || !w.eventDate ? <Info className="size-8 text-slate-400" /> : avail.data === false ? <AlertTriangle className="size-8 text-red-500" /> : <CheckCircle2 className="size-8 text-emerald-500" />}
                <div><p className="text-sm font-semibold">{t('bookings.hallAvailability')}</p><p className={`text-sm ${avail.data === false ? 'text-red-600' : 'text-emerald-600'}`}>{!w.hallName || !w.eventDate ? t('bookings.pickHallDate') : avail.data === false ? t('bookings.hallBusy', { hall: w.hallName }) : t('bookings.hallFree', { hall: w.hallName })}</p></div>
              </div>
              <div className="card p-4"><p className="text-sm font-semibold">{t('bookings.selectedMenu')}</p><p className="text-sm text-muted">{menu ? `${menu.name} · ${money(w.foodPricePerPerson ?? menu.pricePerPerson)} ${t('bookings.perPerson')}` : t('bookings.noMenu')}</p></div>
              <div className="card p-4"><p className="text-sm font-semibold">{t('bookings.expectedRevenue')}</p><p className="text-xl font-bold text-emerald-600">{money(totals.estimatedTotal)}</p><p className="text-xs text-muted">{t('bookings.estimateNote')}</p></div>
            </div>

            <SectionCard title={t('bookings.bookingInfo')} subtitle={t('bookings.bookingInfoHint')}>
              <div className="space-y-3.5">
                {field('clientName', t('bookings.clientName'))}
                <Field label={t('bookings.clientPhone')} required error={errors.clientPhone?.message}><Input dir="ltr" placeholder="+93 700 123 456" {...register('clientPhone')} /></Field>
                {field('eventDate', t('bookings.eventDate'), true, { date: true, min: editing && existing.data && existing.data.eventDate < localToday() ? undefined : localToday() })}
                <ShamsiDate value={w.eventDate} onChange={(iso) => setValue('eventDate', iso, { shouldValidate: true, shouldDirty: true })} />
                <Field label={t('bookings.eventTime')} required>
                  <div className="grid grid-cols-2 gap-2">
                    {(['Day', 'Night'] as const).map((s) => (
                      <label key={s} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm ${w.shift === s ? 'border-brand-600 bg-brand-50' : 'border-line'}`}>
                        <input type="radio" value={s} className="mt-1" {...register('shift')} /><span><span className="block font-medium">{t(`shift.${s}`)}</span><span className="ltr-isolate block text-xs text-muted">{t(`shift.${s}Hours`)}</span></span>
                      </label>))}
                  </div>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t('bookings.eventType')} required><Select {...register('eventType')}>{['Wedding', 'Engagement', 'Reception', 'Birthday', 'Corporate', 'Other'].map((x) => <option key={x} value={x}>{t(`eventTypes.${x}`)}</option>)}</Select></Field>
                  <Field label={t('bookings.hall')} required error={errors.hallName?.message}><Select {...register('hallName')}><option value="">{t('common.select')}</option>{halls.data?.map((h) => <option key={h.id} value={h.name}>{h.name}</option>)}</Select></Field>
                </div>


<div className="grid grid-cols-2 gap-3">

  {/* Original guests — always shown and used by Hawala */}
  {field(
    'guestCount',
    t('bookings.guestCount'),
    true,
    { number: true }
  )}

  {/* Actual guests — ONLY shown when editing */}
  {editing && (
    <Field
      label={t('bookings.actualGuests')}
      required={false}
      error={errors.actualGuestCount?.message}
      hint={t('bookings.actualGuestsHint')}
    >
      <Input
        type="number"
        min={0}
        step={1}
        placeholder={t('bookings.notRecorded')}
        {...register('actualGuestCount', {
          setValueAs: (value) => {
            if (value === '' || value == null) {
              return null
            }
            return Number(value)
          },
        })}
      />
    </Field>
  )}

  {/* Menu */}
  <div className={editing ? 'col-span-2' : ''}>
    <Field
      label={t('bookings.menu')}
      required
      error={errors.menuId?.message}
    >
      <Select
        {...register('menuId', {
          onChange: (e) => {
            const mm = menus.data?.find(
              (x) => x.id === e.target.value
            )

            if (mm) {
              setValue(
                'foodPricePerPerson',
                mm.pricePerPerson,
                { shouldValidate: true }
              )
            }
          },
        })}
      >
        <option value="">
          {t('common.select')}
        </option>

        {menus.data?.map((mm) => (
          <option key={mm.id} value={mm.id}>
            {mm.name} ({money(mm.pricePerPerson)})
          </option>
        ))}
      </Select>
    </Field>
  </div>
 </div>

                <Field label={t('common.notes')} error={errors.notes?.message}><Textarea placeholder={t('bookings.notesPlaceholder')} maxLength={500} {...register('notes')} /></Field>
              </div>
            </SectionCard>

            <SectionCard title={t('bookings.pricing')} subtitle={t('bookings.pricingHint')}>
              <div className="space-y-3.5">
                {field('foodPricePerPerson', t('bookings.foodPrice'), true, { number: true })}
                {field('photographyPrice', t('bookings.photography'), false, { number: true })}
                {safe(w.photographyPrice) > 0 && (
                  <div className="-mt-1 space-y-2 rounded-lg bg-slate-50 p-3" data-testid="vendor-split">
                    <Field label={t('bookings.vendorName')} required={false}><Input value={vendorName} onChange={(e) => setVendorName(e.target.value)} placeholder={t('bookings.vendorPlaceholder')} /></Field>
                    <p className="text-xs text-muted">{t('bookings.vendorSplit', { vendor: money(vendorMoney), hotel: money(safe(w.photographyPrice) - vendorMoney), pct: vendorPct })}</p>
                  </div>)}
                {field('decorationPrice', t('bookings.decoration'), false, { number: true })}
                <p className="text-xs text-muted sm:col-span-2">گل‌سازی: ۵۰٪ برای هوتل و ۵۰٪ برای گل‌ساز؛ مشتری مبلغ کامل را می‌پردازد.</p>
                <Field label="مالیه سالون / Salon Tax" required={false} error={errors.salonTax?.message}>
                  <Input type="number" min="0" step="0.01" {...register('salonTax', { setValueAs: (v: string) => v === '' ? 0 : Number(v) })} />
                </Field>
                <Field
                  label={t('bookings.serviceCharge')}
                  required={false}
                  error={errors.serviceCharge?.message}
                  hint={t('bookings.serviceRateHint')}
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-4 rounded-lg border border-line p-2.5">
                      {([5, 7] as const).map((rate) => (
                        <label key={rate} className="flex cursor-pointer items-center gap-2 text-sm">
                          <input
                            type="radio"
                            name="serviceChargeRate"
                            value={rate}
                            checked={serviceRate === rate}
                            onChange={() => selectServiceRate(rate)}
                            className="accent-brand-600"
                          />
                          <span>{rate}%</span>
                        </label>
                      ))}
                      <span className="text-xs text-muted">
                        {money(foodBase)} × {serviceRate ?? '—'}%
                      </span>
                    </div>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      {...register('serviceCharge', {
                        valueAsNumber: true,
                        onChange: () => setServiceRate(null),
                      })}
                    />
                  </div>
                </Field>
                {field('advancePaid', t('bookings.advancePayment'), false, { number: true })}
                {field('discount', t('bookings.discount'), false, { number: true })}
                {field('otherCharges', t('bookings.otherCharges'), false, { number: true })}
               
                <Field label={t('common.status')}><Select {...register('status')}>{(editing ? ['draft', 'pending', 'confirmed', 'completed'] : ['draft', 'pending', 'confirmed']).map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}</Select></Field>
              </div>
            </SectionCard>

            <SectionCard title={t('bookings.extras')} subtitle={t('bookings.extrasHint')}>
              <div className="space-y-2" data-testid="extras">
                {extras.map((x, i) => (
                  <div key={i} className="grid grid-cols-[1fr_8rem_auto] items-center gap-2">
                    <Input aria-label={t('bookings.extraLabel')} value={x.label} onChange={(e) => setExtras(extras.map((r, j) => (j === i ? { ...r, label: e.target.value } : r)))} />
                    <Input aria-label={t('bookings.extraAmount')} data-testid={`extra-amount-${i}`} type="number" min={0} step="any" value={x.amount} onChange={(e) => setExtras(extras.map((r, j) => (j === i ? { ...r, amount: e.target.valueAsNumber } : r)))} />
                    <button type="button" className="text-red-600" aria-label={t('common.delete')} onClick={() => setExtras(extras.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button>
                  </div>))}
                <Button variant="secondary" type="button" onClick={() => setExtras([...extras, { label: '', amount: 0 }])}><Plus className="size-4" />{t('bookings.addExtra')}</Button>
              </div>
            </SectionCard>

            <div className="h-fit space-y-4 xl:sticky xl:top-20">
              <SectionCard title={t('bookings.estimatedCalc')} subtitle={t('bookings.autoCalc')}>
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between"><dt className="text-muted">{t('bookings.foodCost')} <span className="text-xs">({billingGuests} × {money(safe(w.foodPricePerPerson))})</span></dt><dd className="font-medium">{money(totals.foodTotal)}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">{t('bookings.photography')}</dt><dd>{money(safe(w.photographyPrice))}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">{t('bookings.decoration')}</dt><dd>{money(safe(w.decorationPrice))}</dd></div>
                  {safe(w.salonTax) > 0 && <div className="flex justify-between"><dt className="text-muted">مالیه سالون</dt><dd>{money(safe(w.salonTax))}</dd></div>}
                  <div className="flex justify-between"><dt className="text-muted">{t('bookings.serviceCharge')}</dt><dd>{money(safe(w.serviceCharge))}</dd></div>
                  {safe(w.otherCharges) > 0 && <div className="flex justify-between"><dt className="text-muted">{t('bookings.otherCharges')}</dt><dd>{money(safe(w.otherCharges))}</dd></div>}
                  <div className="flex justify-between border-t border-line pt-2"><dt className="text-muted">{t('bookings.subtotal')}</dt><dd className="font-medium">{money(totals.subtotal)}</dd></div>
                  <div className="flex justify-between text-emerald-600"><dt>{t('bookings.discount')}</dt><dd>- {money(safe(w.discount))}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">{t('bookings.estimatedTotal')}</dt><dd className="font-semibold">{money(totals.estimatedTotal)}</dd></div>
                  <div className="flex justify-between text-red-600"><dt>{t('bookings.advancePaid')}</dt><dd>- {money(totals.received)}</dd></div>
                </dl>
                {menu && reqLines.length > 0 && (
                  <div className="mt-3 border-t border-line pt-3" data-testid="stock-preview">
                    <p className="mb-1 text-sm font-semibold">{t('profit.itemsFromStock')}</p>
                    <ul className="space-y-0.5 text-xs">
                      {reqLines.map((l) => (
                        <li key={l.item.id} className={`flex justify-between gap-2 ${l.status === 'low' ? 'text-red-600' : ''}`}>
                          <span>{l.item.name} · {l.required} {l.item.unit}{l.status === 'low' ? ` (${t('profit.short')} ${l.shortfall})` : ''}</span><span>{money(l.cost)}</span>
                        </li>))}
                    </ul>
                  </div>)}
                {menu && (
                  <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
                    {flowerVendorMoney > 0 && <div className="flex justify-between"><dt className="text-muted">سهم گل‌ساز (۵۰٪)</dt><dd>- {money(flowerVendorMoney)}</dd></div>}
                    {vendorMoney > 0 && <div className="flex justify-between"><dt className="text-muted">{t('profit.vendorShare')}</dt><dd>- {money(vendorMoney)}</dd></div>}
                    {extrasTotal > 0 && <div className="flex justify-between"><dt className="text-muted">{t('profit.extras')}</dt><dd>+ {money(extrasTotal)}</dd></div>}
                    <div className="flex justify-between"><dt className="text-muted">{t('bookings.stockCost')}</dt><dd>- {money(stockCost)}</dd></div>
                    
                    <div className={`flex justify-between font-semibold ${estProfit < 0 ? 'text-red-600' : 'text-emerald-600'}`}><dt>{estProfit < 0 ? t('bookings.estLoss') : t('bookings.estProfit')}</dt><dd>{money(Math.abs(estProfit))}</dd></div>
                  </dl>)}
                <div className="mt-3 flex items-center justify-between rounded-lg bg-brand-50 px-3 py-3"><span className="text-sm font-semibold">{t('bookings.remaining')}</span><span className="text-xl font-bold text-brand-700">{money(totals.remaining)}</span></div>
                <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">{t('bookings.stockNote')}</p>
              </SectionCard>
            </div>

            <div className="xl:col-span-3 flex flex-wrap justify-end gap-2 rounded-xl border border-line bg-white p-4">
              <Button variant="secondary" onClick={() => navigate(-1)}>{t('common.cancel')}</Button>
              {!editing && <Button variant="secondary" loading={m.isPending} onClick={() => void submit('draft')}>{t('bookings.saveDraft')}</Button>}
              <Button variant={editing ? 'primary' : 'secondary'} loading={m.isPending} onClick={() => void submit(w.status as BookingStatus)}>{t('common.save')}</Button>
              {!editing && <Button loading={m.isPending} onClick={() => void submit('confirmed', true)}>{t('bookings.saveAndHawala')}</Button>}
            </div>
          </form>
        )}
      </QueryBoundary>
      {menuDlg && <MenuFormModal key={menuDlg.nonce} open onClose={() => setMenuDlg(null)} onSaved={pickMenu}
        prefill={menuDlg.custom && menu ? { name: `${menu.name} – ${w.clientName || t('menus.customer')}`, pricePerPerson: menu.pricePerPerson, ingredients: menu.ingredients } : undefined} />}
    </>
  )
}
