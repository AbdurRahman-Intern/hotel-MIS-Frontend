
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  ArrowLeft,
  Plus,
  Trash2,
  Warehouse,
} from 'lucide-react'

import { bookingService } from '@/services/bookings.service'
import { inventoryService } from '@/services/inventory.service'
import { useAuth } from '@/stores/auth.store'
import { useFormat } from '@/hooks/useFormat'
import {
  useInvalidate,
  useItems,
  useMovements,
} from '@/hooks/queries'
import { AppError } from '@/lib/axios'
import {
  Button,
  Card,
  Field,
  Input,
  PageHeader,
  QueryBoundary,
  Select,
} from '@/components/ui'

interface IssueLine {
  key: number
  itemId: string
  quantity: string
}

const localToday = () => {
  const d = new Date()
  const local = new Date(
    d.getTime() - d.getTimezoneOffset() * 60000
  )
  return local.toISOString().slice(0, 10)
}

const round2 = (n: number) =>
  Math.round(n * 100) / 100

/**
 * Additional warehouse stock for an existing wedding.
 * Does not change the original Hawala.
 */
export function WeddingExtraIssuePage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { money, num } = useFormat()
  const tenantId = useAuth((s) => s.user?.tenantId)
  const invalidate = useInvalidate()
  const qc = useQueryClient()

  const bookingQ = useQuery({
    queryKey: ['booking', tenantId, id],
    queryFn: () => bookingService.getBooking(id),
    enabled: !!tenantId && !!id,
  })

  const itemsQ = useItems()
  const movementsQ = useMovements()

  const [date, setDate] = useState(localToday())
  const [notes, setNotes] = useState('')

  const [lines, setLines] = useState<IssueLine[]>([
    { key: 1, itemId: '', quantity: '' },
  ])

  const [nextKey, setNextKey] = useState(2)

  const b = bookingQ.data

  // Only dry inventory items belong to Godam.
  const items = (itemsQ.data ?? []).filter(
    (item) =>
      !['Meat', 'Vegetables'].includes(item.category)
  )

  const byId = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [itemsQ.data]
  )

  // History belonging only to this wedding's extra issues.
  const extraHistory = (movementsQ.data ?? []).filter(
    (m) =>
      m.bookingId === id &&
      m.type === 'out' &&
      m.reference.startsWith('EXTRA-WEDDING-')
  )

  const historyCost = round2(
    extraHistory.reduce(
      (total, m) =>
        total + m.quantity * m.unitCost,
      0
    )
  )

  // Calculate the approximate cost using current stock prices.
  const foodCosts = lines.map((line) => {
    const item = byId.get(line.itemId)
    const qty = Number(line.quantity)

    return {
      ...line,
      item,
      qty,
      cost:
        item && Number.isFinite(qty)
          ? round2(qty * item.unitCost)
          : 0,
    }
  })

  const estimate = round2(
    foodCosts.reduce(
      (total, line) => total + line.cost,
      0
    )
  )

  // Avoid selecting one item in multiple rows.
  const ids = lines
    .map((line) => line.itemId)
    .filter(Boolean)

  const distinct = new Set(ids).size === ids.length

  const valid =
    !!b &&
    b.status !== 'cancelled' &&
    b.status !== 'draft' &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    lines.length > 0 &&
    distinct &&
    foodCosts.every(({ item, qty }) =>
      !!item &&
      Number.isFinite(qty) &&
      qty > 0 &&
      Math.abs(
        qty * 100 - Math.round(qty * 100)
      ) < 0.000001 &&
      qty <= item.quantity
    )

  const updateLine = (
    key: number,
    patch: Partial<IssueLine>
  ) => {
    setLines((current) =>
      current.map((line) =>
        line.key === key
          ? { ...line, ...patch }
          : line
      )
    )
  }

  const issueM = useMutation({
    mutationFn: async () => {
      if (!b || !valid) {
        throw new Error('Invalid warehouse issue')
      }

      // Each extra issue has its own reference.
      const reference =
        `EXTRA-WEDDING-${b.reference}-${Date.now()}`

      // Existing stock service records movements
      // associated with this booking.
      await inventoryService.stockOut({
        date,
        reference,
        bookingId: b.id,
        notes:
          'Extra wedding issue' +
          (notes.trim() ? ': ' + notes.trim() : ''),
        lines: foodCosts.map((line) => ({
          itemId: line.item!.id,
          quantity: line.qty,
        })),
      })
    },

    onSuccess: async () => {
      await invalidate(
        'items',
        'movements',
        'profit-loss',
        'bookings'
      )

      await qc.invalidateQueries({
        queryKey: ['profit-loss'],
      })

      toast.success(
        'حواله اضافی ثبت شد و هزینه آن در مفاد محفل حساب می‌شود'
      )

      navigate(`/hotel/bookings/${id}`)
    },

    onError: (error) => {
      console.error(
        'Extra wedding issue failed',
        error
      )

      toast.error(
        error instanceof AppError
          ? error.message
          : 'ثبت حواله اضافی ناموفق بود'
      )
    },
  })

  return (
    <>
      <PageHeader
        title="حواله اضافی گدام"
        subtitle="اجناس اضافی را در جریان محفل از گدام خارج کنید و هزینه را در مفاد محفل حساب کنید"
        breadcrumbs={[
          {
            label: 'رزروها',
            to: '/hotel/bookings',
          },
          {
            label: b?.reference ?? 'محفل',
            to: `/hotel/bookings/${id}`,
          },
          {
            label: 'حواله اضافی',
          },
        ]}
        actions={
          <Link
            to={`/hotel/bookings/${id}`}
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm"
          >
            <ArrowLeft className="size-4" />
            بازگشت
          </Link>
        }
      />

      <QueryBoundary
        queries={[bookingQ, itemsQ, movementsQ]}
      >
        {b && (
          <div className="mx-auto max-w-5xl space-y-5">

            {/* Issue information */}
            <Card className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label="تاریخ حواله" required>
                <Input
                  type="date"
                  value={date}
                  onChange={(e) =>
                    setDate(e.target.value)
                  }
                />
              </Field>

              <Field label="محفل / مرجع">
                <Input
                  value={
                    `${b.eventType} - ${b.clientName} (${b.reference})`
                  }
                  disabled
                />
              </Field>

              <Field label="مشتری">
                <Input value={b.clientName} disabled />
              </Field>

              <Field label="تالار">
                <Input value={b.hallName} disabled />
              </Field>

              <div className="sm:col-span-2">
                <Field label="یادداشت‌ها">
                  <textarea
                    className="input min-h-20"
                    value={notes}
                    onChange={(e) =>
                      setNotes(e.target.value)
                    }
                    maxLength={500}
                  />
                </Field>
              </div>
            </Card>

            {/* Additional items */}
            <Card className="space-y-4 p-5">

              <div className="flex items-center justify-between gap-3">
                <h3 className="flex items-center gap-2 font-semibold">
                  <Warehouse className="size-5" />
                  اجناس اضافی
                </h3>

                <Button
                  variant="secondary"
                  onClick={() => {
                    setLines((current) => [
                      ...current,
                      {
                        key: nextKey,
                        itemId: '',
                        quantity: '',
                      },
                    ])

                    setNextKey((n) => n + 1)
                  }}
                >
                  <Plus className="size-4" />
                  افزودن سطر
                </Button>
              </div>

              <div className="space-y-3">
                {foodCosts.map((line, index) => (
                  <div
                    key={line.key}
                    className="grid items-end gap-3 rounded-lg border border-line p-3 sm:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                  >
                    <Field
                      label={`نام جنس ${index + 1}`}
                      required
                    >
                      <Select
                        value={line.itemId}
                        onChange={(e) =>
                          updateLine(line.key, {
                            itemId: e.target.value,
                          })
                        }
                      >
                        <option value="">
                          انتخاب کنید...
                        </option>

                        {items.map((item) => (
                          <option
                            key={item.id}
                            value={item.id}
                          >
                            {item.name}
                          </option>
                        ))}
                      </Select>
                    </Field>

                    <div className="text-sm">
                      <p className="mb-1 text-muted">
                        موجود / واحد
                      </p>
                      <p className="py-2">
                        {line.item
                          ? `${num(line.item.quantity)} ${line.item.unit}`
                          : '—'}
                      </p>
                    </div>

                    <Field label="مقدار" required>
                      <Input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(line.key, {
                            quantity: e.target.value,
                          })
                        }
                      />
                    </Field>

                    <div className="text-sm">
                      <p className="mb-1 text-muted">
                        هزینه تخمینی
                      </p>
                      <p className="py-2 font-semibold">
                        {money(line.cost)}
                      </p>
                    </div>

                    <Button
                      variant="ghost"
                      disabled={lines.length === 1}
                      onClick={() =>
                        setLines((current) =>
                          current.filter(
                            (v) => v.key !== line.key
                          )
                        )
                      }
                      aria-label="حذف سطر"
                    >
                      <Trash2 className="size-4 text-red-600" />
                    </Button>
                  </div>
                ))}
              </div>

              {!distinct && (
                <p className="text-sm text-red-600">
                  یک جنس را در دو سطر انتخاب نکنید.
                </p>
              )}

              {foodCosts.some(
                (line) =>
                  line.item &&
                  line.qty > line.item.quantity
              ) && (
                <p className="text-sm text-red-600">
                  مقدار درخواستی از موجودی گدام بیشتر است.
                </p>
              )}

              <div className="flex items-center justify-between rounded-lg bg-brand-50 p-4">
                <span className="font-semibold">
                  مجموع هزینه تخمینی حواله
                </span>
                <strong className="text-lg">
                  {money(estimate)}
                </strong>
              </div>

              <p className="text-xs text-muted">
                هنگام ثبت، موجودی واقعی گدام بررسی
                و قیمت همان لحظه ذخیره می‌شود.
                هیچ جنس از حواله اصلی دوباره
                محاسبه نمی‌شود.
              </p>

              <div className="flex justify-end gap-2">
                <Button
                  variant="secondary"
                  onClick={() =>
                    navigate(`/hotel/bookings/${id}`)
                  }
                >
                  لغو
                </Button>

                <Button
                  loading={issueM.isPending}
                  disabled={!valid}
                  onClick={() => issueM.mutate()}
                >
                  تایید و خروج از گدام
                </Button>
              </div>
            </Card>

            {/* Extra issue history */}
            <Card className="space-y-2 p-5">
              <h3 className="font-semibold">
                تاریخچه حواله‌های اضافی این محفل
              </h3>

              {extraHistory.length === 0 ? (
                <p className="text-sm text-muted">
                  هنوز حواله اضافی ثبت نشده است.
                </p>
              ) : (
                <div className="space-y-2">
                  {extraHistory.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-wrap justify-between gap-3 border-b border-line py-2 text-sm"
                    >
                      <span>
                        {m.date} ·{' '}
                        {items.find(
                          (i) => i.id === m.itemId
                        )?.name ?? m.itemId}
                      </span>
                      <span>
                        {num(m.quantity)}
                        {' × '}
                        {money(m.unitCost)}
                        {' = '}
                        <strong>
                          {money(
                            round2(
                              m.quantity * m.unitCost
                            )
                          )}
                        </strong>
                      </span>
                    </div>
                  ))}

                  <div className="flex justify-between font-semibold">
                    <span>
                      مجموع هزینه‌های اضافی
                    </span>
                    <span>
                      {money(historyCost)}
                    </span>
                  </div>
                </div>
              )}
            </Card>

          </div>
        )}
      </QueryBoundary>
    </>
  )
}
