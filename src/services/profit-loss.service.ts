import { api } from '@/lib/axios'
import { bookingService } from './bookings.service'
import { inventoryService } from './inventory.service'
import { employeeService, expenseService, incomeService, partnerService, salaryService } from './resources.service'
import { calcSalary, isRevenueBooking, round2, sum } from '@/lib/domain'
import { eventProfit } from '@/lib/event-profit'
import { loadEventContext } from './event-context'
import type { ProfitLossReport } from '@/types'

/**
 * profit-loss.service.ts  -  the detailed profit / loss report.
 *
 *   per event:   total event revenue (clients pay - photographer's/videographer's share, 50/50 by default)
 *              + extra exchanges (hall rent, other charges)
 *              - total event expenses (food served from stock + service charge paid to the staff)
 *              = profit of the event (negative = loss)
 *   NET PROFIT = sum of the event profits - office expenses (expenses + base salaries)   (+ external income, if any)
 *   Stock BOUGHT is only information: buying stock is not a cost until it is served at an event.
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
  const [bookings, items, employees, expenses, income, salaries, movements, ctx, allPartners] = await Promise.all([
    bookingService.getBookings(), inventoryService.getItems(), employeeService.getEmployees(), expenseService.getExpenses(),
    incomeService.getIncome(), salaryService.getPayments(), inventoryService.getMovements(), loadEventContext(), partnerService.getPartners(),
  ])
  const prefix = month ? `${year}-${String(month).padStart(2, '0')}` : String(year)
  const inPeriod = (d: string) => d.startsWith(prefix)

  // Events: revenue, extra exchanges, expenses, profit of each one
  const bookingRows = bookings.filter(isRevenueBooking).filter((b) => inPeriod(b.eventDate)).sort((a, b) => a.eventDate.localeCompare(b.eventDate))
    .map((b) => {
      const e = eventProfit(b, ctx)
      const received = b.advancePaid + sum(b.payments.map((p) => p.amount))
      return { reference: b.reference, clientName: b.clientName, eventDate: b.eventDate, status: b.status, completed: b.status === 'completed', guests: b.guestCount,
        bookedTotal: e.clientTotal, vendorShare: e.vendorShare, vendorName: e.vendorName, revenue: e.revenue, extras: e.extras, extrasTotal: e.extrasTotal, received,
        foodCost: e.foodCost, foodIssued: e.foodIssued, foodItems: e.foodItems, serviceCharge: e.serviceCharge, serviceShares: e.serviceShares,
        eventExpenses: e.expenses, profit: e.profit, remaining: e.profit }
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
    return { employee: employees.find((e) => e.id === id)?.fullName ?? '-', months: r.length, amount: sum(r.map((p) => calcSalary(p).net - p.serviceCharge)) }
  }).sort((a, b) => b.amount - a.amount)
  const bought = movements.filter((m) => m.type === 'in' && inPeriod(m.date))
  const stockPurchases = [...new Set(bought.map((m) => m.itemId))].map((id) => {
    const r = bought.filter((m) => m.itemId === id); const it = items.find((i) => i.id === id)
    return { item: it?.name ?? '-', unit: it?.unit ?? '', quantity: sum(r.map((m) => m.quantity)), amount: sum(r.map((m) => m.quantity * m.unitCost)) }
  }).sort((a, b) => b.amount - a.amount)

  const clientTotal = round2(sum(bookingRows.map((r) => r.bookedTotal)))
  const vendor = round2(sum(bookingRows.map((r) => r.vendorShare)))
  const eventRevenue = round2(sum(bookingRows.map((r) => r.revenue)))
  const extras = round2(sum(bookingRows.map((r) => r.extrasTotal)))
  const foodCost = round2(sum(bookingRows.map((r) => r.foodCost)))
  const serviceCharge = round2(sum(bookingRows.map((r) => r.serviceCharge)))
  const eventExpenses = round2(sum(bookingRows.map((r) => r.eventExpenses)))
  const eventsProfit = round2(eventRevenue + extras - eventExpenses) // = the sum of the event profits
  const externalTotal = round2(sum(externalIncome.map((r) => r.amount)))
  const expensesTotal = round2(sum(expensesByCategory.map((r) => r.amount)))
  const salaryTotal = round2(sum(salaryRows.map((r) => r.amount)))
  const officeExpenses = round2(expensesTotal) // Salary is already part of wedding Extra Expenses.
  const stockTotal = round2(sum(stockPurchases.map((r) => r.amount))) // information only, NOT a cost
  const profit = round2(eventsProfit - officeExpenses + externalTotal)
  // Partners: each active partner gets (or carries) his % of the net result
  const partners = allPartners.filter((p) => p.status === 'active').sort((a, b) => a.fullName.localeCompare(b.fullName))
    .map((p) => ({ id: p.id, name: p.fullName, sharePercent: p.sharePercent, amount: round2(profit * p.sharePercent / 100), isLoss: profit < 0 }))
  const partnersShare = round2(sum(partners.map((p) => p.amount)))
  return {
    period: month ? 'month' : 'year', year, month,
    totals: { bookingRevenue: clientTotal, vendorShare: vendor, eventRevenue, extras, foodCost, serviceCharge, eventExpenses, eventsProfit, bookingsProfit: eventsProfit,
      externalIncome: externalTotal, expenses: expensesTotal, salaries: salaryTotal, officeExpenses, costs: officeExpenses, profit, isLoss: profit < 0, partnersShare, hotelShare: round2(profit - partnersShare), stockPurchased: stockTotal,
      received: round2(sum(bookingRows.map((r) => r.received))), outstanding: round2(sum(bookingRows.map((r) => Math.max(0, r.bookedTotal - r.received)))) },
    bookings: bookingRows, partners, externalIncome, expensesByCategory, salaries: salaryRows, stockPurchases,
  }
}
