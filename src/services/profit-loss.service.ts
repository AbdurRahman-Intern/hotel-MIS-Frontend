import { api } from '@/lib/axios'
import { bookingService } from './bookings.service'
import { inventoryService } from './inventory.service'
import { employeeService, expenseService, incomeService, salaryService } from './resources.service'
import { bookingFoodCost, buildRequisition, calcBookingTotals, calcSalary, isRevenueBooking, round2, sum } from '@/lib/domain'
import type { ProfitLossReport } from '@/types'

/**
 * profit-loss.service.ts  -  the detailed profit / loss report.
 *
 *   per booking:   remaining = booking value - food served from stock (the menu items for its guests, at stock price)
 *   bookings profit = the sum of what remains of every booking
 *   profit = bookings profit + external income - expenses - salaries paid          negative = LOSS
 *   Stock BOUGHT is only information: buying stock is not a cost until it is served at a booking.
 *
 * LARAVEL MODE: GET /reports/profit-loss?year=2026&month=11  (ProfitLossService.php builds it).
 * DEMO MODE:    the same report is built in the browser from the demo data (function below).
 * Keep both identical. When the demo is no longer needed, delete buildLocally().
 *
 * @param year   e.g. 2026
 * @param month  1-12 for one month, or null for the whole year
 */
const DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

export async function getProfitLoss(year: number, month: number | null): Promise<ProfitLossReport> {
  if (!DEMO) {
    const { data } = await api.get<ProfitLossReport>('/reports/profit-loss', { params: month ? { year, month } : { year } })
    return data
  }
  return buildLocally(year, month)
}

/** DEMO MODE ONLY. Same rules as the server. */
async function buildLocally(year: number, month: number | null): Promise<ProfitLossReport> {
  const [bookings, items, employees, expenses, income, salaries, movements, menus] = await Promise.all([
    bookingService.getBookings(), inventoryService.getItems(), employeeService.getEmployees(), expenseService.getExpenses(),
    incomeService.getIncome(), salaryService.getPayments(), inventoryService.getMovements(), bookingService.getMenus(),
  ])
  const prefix = month ? `${year}-${String(month).padStart(2, '0')}` : String(year)
  const inPeriod = (d: string) => d.startsWith(prefix)

  // Bookings: value, food served from stock, what remains
  const bookingRows = bookings.filter(isRevenueBooking).filter((b) => inPeriod(b.eventDate)).sort((a, b) => a.eventDate.localeCompare(b.eventDate))
    .map((b) => {
      const c = calcBookingTotals({ ...b, guestCount: b.actualGuestCount ?? b.guestCount })
      const food = bookingFoodCost(b, menus, items, movements)
      // Items behind the food cost: what was issued (grouped by item) or, if not issued yet, the estimate.
      const out = movements.filter((m) => m.type === 'out' && m.bookingId === b.id)
      const foodItems = out.length
        ? [...new Set(out.map((m) => m.itemId))].map((id) => { const r = out.filter((m) => m.itemId === id); const it = items.find((i) => i.id === id); return { item: it?.name ?? '-', unit: it?.unit ?? '', quantity: round2(sum(r.map((m) => m.quantity))), cost: round2(sum(r.map((m) => m.quantity * m.unitCost))) } })
        : buildRequisition(menus.find((m) => m.id === b.menuId), b.guestCount, items).map((l) => ({ item: l.item.name, unit: l.item.unit, quantity: l.required, cost: l.cost }))
      return { reference: b.reference, clientName: b.clientName, eventDate: b.eventDate, guests: b.guestCount, bookedTotal: c.estimatedTotal, received: c.received,
        foodCost: food.cost, foodIssued: food.issued, foodItems, remaining: round2(c.estimatedTotal - food.cost) }
    })

  // External income
  const extRows = income.filter((x) => inPeriod(x.date))
  const externalIncome = [...new Set(extRows.map((x) => x.source))].map((source) => {
    const r = extRows.filter((x) => x.source === source); return { source, count: r.length, amount: sum(r.map((x) => x.amount)) }
  }).sort((a, b) => b.amount - a.amount)

  // Costs
  const expRows = expenses.filter((x) => inPeriod(x.date))
  const expensesByCategory = [...new Set(expRows.map((x) => x.category))].map((category) => {
    const r = expRows.filter((x) => x.category === category).sort((a, b) => a.date.localeCompare(b.date))
    return { category, amount: sum(r.map((x) => x.amount)), entries: r.map((x) => ({ date: x.date, description: x.description, amount: x.amount })) }
  }).sort((a, b) => b.amount - a.amount)
  const paid = salaries.filter((p) => p.status === 'paid' && inPeriod(p.month))
  const salaryRows = [...new Set(paid.map((p) => p.employeeId))].map((id) => {
    const r = paid.filter((p) => p.employeeId === id)
    return { employee: employees.find((e) => e.id === id)?.fullName ?? '-', months: r.length, amount: sum(r.map((p) => calcSalary(p).net)) }
  }).sort((a, b) => b.amount - a.amount)
  const bought = movements.filter((m) => m.type === 'in' && inPeriod(m.date))
  const stockPurchases = [...new Set(bought.map((m) => m.itemId))].map((id) => {
    const r = bought.filter((m) => m.itemId === id); const it = items.find((i) => i.id === id)
    return { item: it?.name ?? '-', unit: it?.unit ?? '', quantity: sum(r.map((m) => m.quantity)), amount: sum(r.map((m) => m.quantity * m.unitCost)) }
  }).sort((a, b) => b.amount - a.amount)

  const bookingRevenue = round2(sum(bookingRows.map((r) => r.bookedTotal)))
  const foodCost = round2(sum(bookingRows.map((r) => r.foodCost)))
  const bookingsProfit = round2(bookingRevenue - foodCost) // = the sum of "what remains" of every booking
  const externalTotal = round2(sum(externalIncome.map((r) => r.amount)))
  const expensesTotal = round2(sum(expensesByCategory.map((r) => r.amount)))
  const salaryTotal = round2(sum(salaryRows.map((r) => r.amount)))
  const stockTotal = round2(sum(stockPurchases.map((r) => r.amount))) // information only, NOT a cost
  const costs = round2(expensesTotal + salaryTotal)
  const profit = round2(bookingsProfit + externalTotal - costs)
  return {
    period: month ? 'month' : 'year', year, month,
    totals: { bookingRevenue, foodCost, bookingsProfit, externalIncome: externalTotal, expenses: expensesTotal, salaries: salaryTotal, costs, profit, isLoss: profit < 0, stockPurchased: stockTotal,
      received: round2(sum(bookingRows.map((r) => r.received))), outstanding: round2(sum(bookingRows.map((r) => Math.max(0, r.bookedTotal - r.received)))) },
    bookings: bookingRows, externalIncome, expensesByCategory, salaries: salaryRows, stockPurchases,
  }
}
