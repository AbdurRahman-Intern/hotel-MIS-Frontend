// Single source of truth for business calculations. Never re-implement these inside components.
import type { Booking, InventoryItem, Loan, LoanStatus, Menu, Employee, SalaryPayment, Partner, StockMovement } from '@/types'

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
export const round2 = (n: number) => Math.round(n * 100) / 100

// ---------- Bookings ----------
export interface BookingTotals {
  foodTotal: number
  subtotal: number
  /** Booked (contractual) revenue. NOT cash received and NOT profit. */
  estimatedTotal: number
  received: number
  remaining: number
}

type BookingPricing = Pick<Booking, 'guestCount' | 'foodPricePerPerson' | 'photographyPrice' | 'decorationPrice' | 'serviceCharge' | 'otherCharges' | 'salonTax' | 'discount' | 'advancePaid'> & { payments?: Booking['payments']; actualGuestCount?: number | null }

export function calcBookingTotals(b: BookingPricing): BookingTotals {
  const foodTotal = (b.actualGuestCount ?? b.guestCount) * b.foodPricePerPerson
  const subtotal = foodTotal + b.photographyPrice + b.decorationPrice + b.serviceCharge + b.otherCharges + (b.salonTax ?? 0)
  const estimatedTotal = Math.max(0, subtotal - b.discount)
  const received = b.advancePaid + sum((b.payments ?? []).map((p) => p.amount))
  return { foodTotal, subtotal, estimatedTotal, received, remaining: Math.max(0, estimatedTotal - received) }
}

/** Cancelled and draft bookings do not count as booked revenue. */
export const isRevenueBooking = (b: Booking) => b.status === 'confirmed' || b.status === 'completed' || b.status === 'pending'

// ---------- Inventory ----------
export type StockStatus = 'in_stock' | 'low' | 'out'
export const stockValue = (i: Pick<InventoryItem, 'quantity' | 'unitCost'>) => round2(i.quantity * i.unitCost)
export function stockStatus(i: Pick<InventoryItem, 'quantity' | 'minQuantity'>): StockStatus {
  if (i.quantity <= 0) return 'out'
  if (i.quantity < i.minQuantity) return 'low'
  return 'in_stock'
}

export interface RequisitionLine {
  item: InventoryItem
  perPerson: number
  required: number
  available: number
  cost: number
  status: 'in_stock' | 'low'
  shortfall: number
}

/** Generates ingredient requirements from a menu recipe and guest count. Does NOT touch stock. */
export function buildRequisition(menu: Menu | undefined, guests: number, items: InventoryItem[]): RequisitionLine[] {
  if (!menu) return []
  const lines: RequisitionLine[] = []
  for (const ing of menu.ingredients) {
    const item = items.find((i) => i.id === ing.inventoryItemId)
    if (!item) continue
    const required = round2(ing.perPerson * guests)
    lines.push({
      item, perPerson: ing.perPerson, required, available: item.quantity, cost: round2(required * item.unitCost),
      status: item.quantity < required ? 'low' : 'in_stock', shortfall: Math.max(0, round2(required - item.quantity)),
    })
  }
  return lines
}

export const isMeat = (l: RequisitionLine) => l.item.category === 'Meat'
export const isVegetable = (l: RequisitionLine) => l.item.category === 'Vegetables'

export function movementTotal(m: Pick<StockMovement, 'quantity' | 'unitCost'>) {
  return round2(m.quantity * m.unitCost)
}

// ---------- Employees / salaries ----------
export function calcSalary(p: Pick<SalaryPayment, 'basicSalary' | 'serviceCharge' | 'advanceDeduction' | 'otherDeduction'>) {
  const gross = p.basicSalary + p.serviceCharge
  const deductions = p.advanceDeduction + p.otherDeduction
  return { gross, deductions, net: Math.max(0, gross - deductions) }
}
export const defaultServiceCharge = (e: Pick<Employee, 'serviceChargeEligible'>, pool = 0) => (e.serviceChargeEligible ? pool : 0)

// ---------- Partners ----------
export function calcPartner(p: Partner) {
  const contributed = sum(p.transactions.filter((t) => t.type === 'contribution').map((t) => t.amount))
  const profitShare = sum(p.transactions.filter((t) => t.type === 'profit_share').map((t) => t.amount))
  const withdrawn = sum(p.transactions.filter((t) => t.type === 'withdrawal').map((t) => t.amount))
  // Withdrawals reduce the partner's account balance. They are NOT operating expenses.
  return { contributed, profitShare, withdrawn, balance: profitShare - withdrawn }
}

// ---------- Loans ----------
export function calcLoan(l: Loan): { repaid: number; outstanding: number; status: LoanStatus } {
  const repaid = sum(l.repayments.map((r) => r.amount))
  const outstanding = Math.max(0, l.amount - repaid)
  const status: LoanStatus = outstanding === 0 ? 'settled' : repaid > 0 ? 'partial' : 'open'
  return { repaid, outstanding, status }
}

// ---------- Menus ----------
/**
 * Cost of food for ONE guest = sum of (quantity per person x warehouse unit cost).
 * Used on the Menus page to show the hotel its margin: price per person - cost per person.
 * Ingredients whose warehouse item was deleted are skipped.
 */
export function menuCost(ingredients: { inventoryItemId: string; perPerson: number }[], items: { id: string; unitCost: number }[]) {
  return round2(sum(ingredients.map((g) => (items.find((i) => i.id === g.inventoryItemId)?.unitCost ?? 0) * (Number.isFinite(g.perPerson) ? g.perPerson : 0))))
}

// ---------- Dates ----------
/** Today as YYYY-MM-DD in the user's own timezone (toISOString() would use UTC and can be a day off). */
export function localToday(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ---------- Food cost of a booking ----------
/**
 * Food cost of ONE booking = the menu items served to its guests, at the stock price.
 *  - issued:  the stock-out rows linked to the booking (what was really taken out of the warehouse)
 *  - otherwise: an ESTIMATE = recipe x guests x today's stock price   (issued = false)
 * `remaining` of the booking = its total - food cost  (what is left; negative = a loss on this booking).
 */
export function bookingFoodCost(
  b: Pick<Booking, 'id' | 'menuId' | 'guestCount'>, menus: Menu[], items: InventoryItem[], movements: StockMovement[],
): { cost: number; issued: boolean } {
  const out = movements.filter((m) => m.type === 'out' && m.bookingId === b.id)
  if (out.length) return { cost: round2(sum(out.map((m) => m.quantity * m.unitCost))), issued: true }
  const lines = buildRequisition(menus.find((m) => m.id === b.menuId), b.guestCount, items)
  return { cost: round2(sum(lines.map((l) => l.cost))), issued: false }
}
