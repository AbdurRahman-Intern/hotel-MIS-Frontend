import { api, AppError } from '@/lib/axios'
import { calcBookingTotals, localToday } from '@/lib/domain'
import { DEFAULT_SERVICE_PERCENT, defaultExtras, serviceShares } from '@/lib/event-profit'
import { requireTenantId } from '@/stores/auth.store'
import { tenantResource } from './tenant-resource'
import { releaseRequisition, syncRequisition } from './requisition.service'
import { hotelService } from './hotels.service'
import { employeeService, incomeService } from './resources.service'
import type { Booking, Hall, Menu, RequisitionResult } from '@/types'

/**
 * bookings.service.ts  -  everything the Bookings screens need from the API.
 *
 * LARAVEL MODE (default)  the server does the hard work:
 *   - creates the booking reference (BK-2026-001) inside a database transaction
 *   - refuses a hall that is already taken for that date + shift (HTTP 422)
 *   - adds payments and cancels through their own endpoints
 * DEMO MODE (GitHub Pages)  the browser does that work itself, as the old prototype did.
 *
 * Laravel endpoints used (hotel-saas-api/routes/api.php):
 *   GET/POST /bookings    GET/PATCH/DELETE /bookings/{id}
 *   POST /bookings/{id}/payments    POST /bookings/{id}/cancel
 *   GET /menus    GET /halls
 */

/** True on the GitHub Pages demo (VITE_DEMO_MODE=true). */
const DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

/** Standard CRUD helpers for each collection (see tenant-resource.ts). */
const bookings = tenantResource<Booking>('bookings', 'bk')
const menus = tenantResource<Menu>('menus', 'menu')
const halls = tenantResource<Hall>('halls', 'hall')

/** A saved booking plus what happened to the warehouse (taken out of stock, or not enough stock). */
export type SavedBooking = Booking & { requisition?: RequisitionResult }

/** What the booking form sends. The server (or demo code) adds id, reference and createdAt. */
export type BookingInput =
  Omit<
    Booking,
    'id' | 'tenantId' | 'reference' | 'createdAt' | 'actualGuestCount'
  > & {
    actualGuestCount?: number | null
  }

/**
 * Laravel answers "this hall is taken" as 422 with an error on the field `hallName`.
 * The form only knows the code 'hall_taken', so we translate that one case and pass every other error on.
 *
 * @param e  whatever the API call threw
 * @returns  never returns, it always throws
 */
function rethrowHallClash(e: unknown): never {
  if (e instanceof AppError && e.code === 'validation' && e.fields?.hallName) {
    throw new AppError('validation', 'hall_taken', e.fields)
  }
  // Laravel refuses a booking date before today with an error on `eventDate`.
  if (e instanceof AppError && e.code === 'validation' && e.fields?.eventDate) {
    throw new AppError('validation', 'past_date', e.fields)
  }
  throw e
}

export const bookingService = {
  /** All bookings of this hotel. */
  getBookings: bookings.list,

  /** One booking by id. */
  getBooking: bookings.get,

  /** Menus for the booking form's menu dropdown. */
  getMenus: menus.list,

  /** Halls for the booking form's hall dropdown. */
  getHalls: halls.list,

  /**
   * Create a booking.
   * Laravel: POST /bookings. The server picks the reference and checks hall availability atomically.
   * Demo: the browser counts existing bookings to make a reference, then checks the hall.
   *
   * @throws AppError('validation', 'hall_taken') when the hall is already booked for that date + shift
   */
  async createBooking(input: BookingInput): Promise<SavedBooking> {
    if (!DEMO) {
      try {
        // Laravel also takes the menu items out of the warehouse and answers with `requisition`.
        return await bookings.create(input as Omit<Booking, 'id' | 'tenantId'>) as SavedBooking
      } catch (e) {
        return rethrowHallClash(e)
      }
    }

    // ---- DEMO MODE ONLY ----
    if (input.eventDate < localToday()) throw new AppError('validation', 'past_date') // same rule as Laravel
    const tenantId = requireTenantId()
    const existing = await bookings.list()
    const next = existing.length + 1
    const { data: hotel } = await api.get<{ slug: string }>(`/hotels/${tenantId}`)
    const tag = hotel.slug.split('-').map((w) => w[0]).join('').toUpperCase()
    await assertHallFree(input.hallName, input.eventDate, input.shift)
    const created = await bookings.create({
      ...input,
      actualGuestCount: input.actualGuestCount ?? null,
      extras: input.extras ?? defaultExtras(),
      reference: `BK-${new Date().getFullYear()}-${tag}-${String(next).padStart(3, '0')}`,
      createdAt: new Date().toISOString(),
    })
    // Same as the server: take the menu items out of stock (menu recipe x guests).
    return { ...created, requisition: await syncRequisition(created) }
  },

  /**
   * Change some fields of a booking.
   * Laravel re-checks hall availability.
   */
  async updateBooking(id: string, patch: Partial<BookingInput>): Promise<SavedBooking> {
    if (!DEMO) {
      try {
        return await bookings.update(id, patch) as SavedBooking
      } catch (e) {
        return rethrowHallClash(e)
      }
    }
    // A past date is refused only when the date is being CHANGED (old bookings can still be edited).
    if (patch.eventDate && patch.eventDate < localToday() && patch.eventDate !== (await bookings.get(id)).eventDate) throw new AppError('validation', 'past_date')
    if (patch.hallName && patch.eventDate && patch.shift) await assertHallFree(patch.hallName, patch.eventDate, patch.shift, id)
    const before = await bookings.get(id)
    if (patch.status === 'completed' && before.status !== 'completed') await assertCanComplete({ ...before, ...patch })
    let updated = await bookings.update(id, patch)
    if (patch.status === 'completed' && before.status !== 'completed') updated = await bookings.update(id, await completionFields(updated))
    else if (before.status === 'completed' && patch.status && patch.status !== 'completed') updated = await bookings.update(id, { completedAt: null, serviceShares: [] })
    // Guests, menu or status may have changed: make the warehouse match again.
    return { ...updated, requisition: await syncRequisition(updated) }
  },

  /**
   * Mark the event as completed (it must have started). Optionally record how many guests really came.
   * The service charge is shared among the eligible staff right now and the result is saved.
   * Laravel: POST /bookings/{id}/complete  { actualGuestCount? }
   */
  async completeBooking(id: string, actualGuestCount?: number | null): Promise<Booking> {
    if (!DEMO) {
      try {
        return (await api.post<Booking>(`/bookings/${id}/complete`, actualGuestCount == null ? {} : { actualGuestCount })).data
      } catch (e) {
        if (e instanceof AppError && e.code === 'validation' && e.fields?.status) throw new AppError('validation', 'not_started', e.fields)
        throw e
      }
    }
    const b = await bookings.get(id)
    if (b.status !== 'completed') await assertCanComplete(b)
    const updated = await bookings.update(id, { status: 'completed', ...(actualGuestCount != null ? { actualGuestCount } : {}) })
    return bookings.update(id, await completionFields(updated))
  },

  /** A completed event goes back to "confirmed"; its saved staff shares are removed. Laravel: POST /bookings/{id}/reopen */
  async reopenBooking(id: string): Promise<Booking> {
    if (!DEMO) return (await api.post<Booking>(`/bookings/${id}/reopen`)).data
    return bookings.update(id, { status: 'confirmed', completedAt: null, serviceShares: [] })
  },

  /**
   * Cancel a booking. The record is kept for history and the hall becomes free again.
   * REFUND (cash): `refundAmount` is how much of the received money is given back (0 .. received, default 0).
   * The part that is kept becomes external income. Laravel: POST /bookings/{id}/cancel { refundAmount, reason }
   * The items taken out of stock for the booking are put back (the food will not be served).
   * Laravel: POST /bookings/{id}/cancel
   */
  cancelBooking: async (id: string, opts: { refundAmount?: number; reason?: string } = {}): Promise<Booking> => {
    if (!DEMO) return (await api.post<Booking>(`/bookings/${id}/cancel`, opts)).data
    const b = await bookings.get(id)
    if (b.status === 'cancelled') return b
    const received = calcBookingTotals(b).received
    const refund = Math.round((opts.refundAmount ?? 0) * 100) / 100
    if (refund < 0 || refund > received) throw new AppError('validation', 'refund_too_large')
    await releaseRequisition(id)
    // The cash that is not given back is kept: it is booked as external income so the profit report includes it.
    if (received - refund > 0) {
      await incomeService.createIncome({ date: localToday(), source: 'Other', description: `Cancelled booking ${b.reference} - deposit kept`, amount: received - refund, receivedBy: '', notes: '' })
    }
    return bookings.update(id, { status: 'cancelled', completedAt: null, serviceShares: [], refundAmount: refund, cancelReason: opts.reason ?? null })
  },

  /** Permanently delete a booking (its items go back into the warehouse first). */
  deleteBooking: async (id: string): Promise<void> => {
    if (DEMO) await releaseRequisition(id)
    return bookings.remove(id)
  },

  /**
   * The manual "Send to warehouse" button. Same as saving the booking: it can never issue twice.
   * Laravel: POST /bookings/{id}/requisition/issue
   */
  async issueRequisition(id: string): Promise<RequisitionResult> {
    if (!DEMO) return (await api.post<{ requisition: RequisitionResult }>(`/bookings/${id}/requisition/issue`)).data.requisition
    return syncRequisition(await bookings.get(id))
  },

  /**
   * Record a CASH payment received after the advance (cash is the only payment method for now).
   * Laravel: POST /bookings/{id}/payments  { date, amount }  -> returns the updated booking.
   *
   * @param id      booking id
   * @param amount  money received (must be greater than 0)
   * @param date    'YYYY-MM-DD'
   */
  async addPayment(id: string, amount: number, date: string, note?: string): Promise<Booking> {
    if (!DEMO) {
      const { data } = await api.post<Booking>(`/bookings/${id}/payments`, { date, amount, method: 'cash', note })
      return data
    }
    const b = await bookings.get(id)
    // Same rules as Laravel: no payment for a cancelled/draft booking, and never more than the client still owes.
    if (b.status === 'cancelled' || b.status === 'draft') throw new AppError('validation', 'payment_not_allowed')
    if (Math.round(amount * 100) > Math.round(calcBookingTotals(b).remaining * 100)) throw new AppError('validation', 'payment_too_large')
    return bookings.update(id, { payments: [...b.payments, { date, amount, method: 'cash', note: note ?? null }] })
  },

  /**
   * Is this hall free on that date + shift? Used by the booking form to warn the user early.
   * Cancelled bookings never block a hall. The final check still happens on the server when saving.
   * Laravel: GET /bookings?hallName=..&eventDate=..&shift=.. (the API supports these filters)
   *
   * @param excludeId  the booking being edited, so it does not clash with itself
   */
  async isHallAvailable(hallName: string, eventDate: string, shift: string, excludeId?: string): Promise<boolean> {
    let candidates: Booking[]
    if (DEMO) {
      candidates = await bookings.list()
    } else {
      const { data } = await api.get<Booking[]>('/bookings', { params: { hallName, eventDate, shift } })
      candidates = data
    }
    return !candidates.some(
      (b) => b.id !== excludeId && b.status !== 'cancelled' && b.hallName === hallName && b.eventDate === eventDate && b.shift === shift,
    )
  },
}

/** DEMO MODE ONLY: throws the 'hall_taken' error the booking form already knows how to show. */
async function assertHallFree(hall: string, date: string, shift: string, excludeId?: string) {
  if (!(await bookingService.isHallAvailable(hall, date, shift, excludeId))) {
    throw new AppError('validation', 'hall_taken')
  }
}

/** DEMO MODE ONLY: an event can only be completed after it has started, and not when draft or cancelled. */
async function assertCanComplete(b: Pick<Booking, 'status' | 'eventDate'>) {
  if (b.status === 'draft' || b.status === 'cancelled' || b.eventDate > localToday()) throw new AppError('validation', 'not_started')
}

/** DEMO MODE ONLY: when the event is completed: the time, and the staff shares of the service charge saved for good. */
async function completionFields(b: Booking): Promise<Partial<Booking>> {
  const [employees, hotel] = await Promise.all([employeeService.getEmployees(), hotelService.getOwnHotel()])
  const { shares } = serviceShares({ ...b, status: 'confirmed' }, { employees, servicePercent: hotel.serviceChargePercent ?? DEFAULT_SERVICE_PERCENT })
  return { completedAt: new Date().toISOString(), serviceShares: shares }
}
