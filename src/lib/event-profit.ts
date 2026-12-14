import { bookingFoodCost, buildRequisition, calcBookingTotals, round2, sum } from './domain'
import type { Booking, Employee, EventProfit, InventoryItem, Menu, StockMovement } from '@/types'

/**
 * event-profit.ts  -  profit or loss of ONE event. Identical to EventProfitService.php (the server); this copy is
 * used by the demo mode (GitHub Pages) and by the booking screens for a live preview.
 *
 *   Total event revenue    = what the client pays - the vendor's share of photography/videography (50/50 by default)
 *   + Extra exchanges      = hall rent, other miscellaneous charges added to the event
 *   - Total event expenses = food served from the warehouse + the service charge paid to the staff
 *   = profit of the event  (negative = loss)
 *   Net profit of a period = SUM(event profits) - office expenses.
 */

/** Rows every NEW event starts with (amount 0): hall rent and other charges. Same as config/hotel.php. */
export const DEFAULT_EXTRA_LABELS = ['Hall rent', 'Other charges']
export const defaultExtras = () => DEFAULT_EXTRA_LABELS.map((label) => ({ label, amount: 0 }))

export const DEFAULT_SERVICE_PERCENT = 10
export const DEFAULT_VENDOR_PERCENT = 50

/** Splits money equally; the cents that do not divide go to the first people so the total is exact. */
export function splitEvenly(pool: number, people: number): number[] {
  if (people <= 0 || pool <= 0) return []
  const cents = Math.round(pool * 100)
  const base = Math.floor(cents / people)
  const extra = cents - base * people
  return Array.from({ length: people }, (_, i) => (base + (i < extra ? 1 : 0)) / 100)
}

/** The part of the photography/videography price that belongs to the vendor. 20,000 at 50% -> 10,000. */
export const vendorShare = (photographyPrice: number, percent: number) => round2((photographyPrice * percent) / 100)

export interface EventProfitContext {
  menus: Menu[]
  items: InventoryItem[]
  movements: StockMovement[]
  employees: Employee[]
  servicePercent: number
  vendorPercent: number
}

/** Employees who share the service charge: eligible AND active. */
export const eligibleStaff = (employees: Employee[]) => employees.filter((e) => e.serviceChargeEligible && e.status === 'active')

/** The items behind the food cost: what was issued (grouped by item) or, if not issued yet, the estimate. */
function foodItems(b: Booking, ctx: EventProfitContext) {
  const out = ctx.movements.filter((m) => m.type === 'out' && m.bookingId === b.id)
  if (out.length) {
    return [...new Set(out.map((m) => m.itemId))].map((id) => {
      const r = out.filter((m) => m.itemId === id); const it = ctx.items.find((i) => i.id === id)
      return { item: it?.name ?? '-', unit: it?.unit ?? '', quantity: round2(sum(r.map((m) => m.quantity))), cost: round2(sum(r.map((m) => m.quantity * m.unitCost))) }
    })
  }
  return buildRequisition(ctx.menus.find((m) => m.id === b.menuId), b.guestCount, ctx.items).map((l) => ({ item: l.item.name, unit: l.item.unit, quantity: l.required, cost: l.cost }))
}

/** Service charge shares of one event: saved ones when completed, otherwise an estimate from today's staff list. */
export function serviceShares(b: Booking, ctx: Pick<EventProfitContext, 'employees' | 'servicePercent'>) {
  if (b.status === 'completed' && b.serviceShares && b.serviceShares.length) return { shares: b.serviceShares, final: true }
  const staff = eligibleStaff(ctx.employees)
  const parts = splitEvenly(round2((b.serviceCharge * ctx.servicePercent) / 100), staff.length)
  return { shares: staff.map((e, i) => ({ employeeId: e.id, employee: e.fullName, amount: parts[i] ?? 0 })), final: false }
}

export function eventProfit(b: Booking, ctx: EventProfitContext): EventProfit {
  const clientTotal = calcBookingTotals(b).estimatedTotal
  const flowerVendor = round2(b.decorationPrice * 0.50)
  const vendor = round2(vendorShare(b.photographyPrice, ctx.vendorPercent) + flowerVendor)
  const revenue = round2(clientTotal - vendor)
  const extras = (b.extras ?? []).map((x) => ({ label: x.label, amount: round2(x.amount) }))
  const extrasTotal = round2(sum(extras.map((x) => x.amount)))
  const food = bookingFoodCost(b, ctx.menus, ctx.items, ctx.movements)
  const sc = serviceShares(b, ctx)
  const serviceCharge = round2(sum(sc.shares.map((s) => s.amount)))
  // Service/salary already recorded as wedding Extra Expenses Hawala.
  const expenses = round2(food.cost)
  return {
    clientTotal: round2(clientTotal), vendorShare: vendor, decorationShare: flowerVendor, vendorName: b.vendorName ?? null, revenue, extras, extrasTotal,
    foodCost: food.cost, foodIssued: food.issued, foodItems: foodItems(b, ctx),
    serviceCharge, serviceShares: sc.shares, serviceFinal: sc.final,
    expenses, profit: round2(revenue + extrasTotal - expenses),
  }
}
