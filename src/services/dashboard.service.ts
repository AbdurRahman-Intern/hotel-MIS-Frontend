import { api } from '@/lib/axios'
import { bookingService } from './bookings.service'
import { inventoryService } from './inventory.service'
import { menuService } from './menus.service'
import { employeeService, expenseService, incomeService, loanService, salaryService } from './resources.service'
import { bookingFoodCost, calcBookingTotals, calcLoan, calcSalary, isRevenueBooking, stockStatus, stockValue, sum } from '@/lib/domain'
import type { DashboardStatistics } from '@/types'

/** True on the GitHub Pages demo (VITE_DEMO_MODE=true): no server, so numbers are calculated in the browser. */
const DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

const TODAY = () => new Date().toISOString().slice(0, 10)

/**
 * Dashboard numbers for the hotel owner.
 *
 * LARAVEL MODE (default): GET /dashboard?year=2026. The server calculates everything
 *   (hotel-saas-api/app/Services/DashboardService.php, same formulas as computeDashboardLocally below).
 * DEMO MODE (GitHub Pages): computed in the browser from the demo data.
 *
 * @param year  the year of the yearly numbers and the chart (default: this year)
 */
export async function getHotelDashboard(year = new Date().getFullYear()): Promise<DashboardStatistics> {
  if (!DEMO) {
    const { data } = await api.get<DashboardStatistics>('/dashboard', { params: { year } })
    return data
  }
  return computeDashboardLocally(year)
}

/**
 * DEMO MODE ONLY. Computes the dashboard in the browser from tenant-scoped data.
 * Definitions: "income" = CASH RECEIVED from bookings + external income. "profit" = booking value - food served from stock + external income - expenses - paid salaries (negative = loss). "Booked revenue" is reported separately in Reports.
 * Keep it identical to DashboardService.php; when the demo is no longer needed, delete this function.
 */
async function computeDashboardLocally(year: number): Promise<DashboardStatistics> {
  const [bookings, items, employees, expenses, income, loans, salaries, movements, menus] = await Promise.all([
    bookingService.getBookings(), inventoryService.getItems(), employeeService.getEmployees(),
    expenseService.getExpenses(), incomeService.getIncome(), loanService.getLoans(), salaryService.getPayments(), inventoryService.getMovements(), bookingService.getMenus(),
  ])
  // Food served from stock per booking: real (issued) or an estimate (recipe x guests x stock price).
  const food = new Map(bookings.map((b) => [b.id, bookingFoodCost(b, menus, items, movements).cost]))
  const today = TODAY()
  const ym = today.slice(0, 7)
  const live = bookings.filter((b) => b.status !== 'cancelled' && b.status !== 'draft')

  const monthly = Array.from({ length: 12 }, (_, i) => {
    const key = `${year}-${String(i + 1).padStart(2, '0')}`
    const mb = live.filter((b) => b.eventDate.startsWith(key))
    const external = sum(income.filter((x) => x.date.startsWith(key)).map((x) => x.amount))
    const cash = sum(mb.map((b) => calcBookingTotals({ ...b, guestCount: b.actualGuestCount ?? b.guestCount }).received)) + external
    // The profit logic: per booking, value - food served from stock; then add the rest.
    const bookingRevenue = sum(mb.map((b) => calcBookingTotals({ ...b, guestCount: b.actualGuestCount ?? b.guestCount }).estimatedTotal))
    const foodCost = sum(mb.map((b) => food.get(b.id) ?? 0))
    const monthExpenses = expenses.filter((x) => x.date.startsWith(key))
    const spent = sum(monthExpenses.map((x) => x.amount))
    // This month's expenses split by the category the owner typed.
    const expenseBreakdown: Record<string, number> = {}
    monthExpenses.forEach((x) => { expenseBreakdown[x.category] = (expenseBreakdown[x.category] ?? 0) + x.amount })
    // Net salaries paid for this month.
    const paid = sum(salaries.filter((s) => s.status === 'paid' && s.month === key).map((s) => calcSalary(s).net))
    // Stock BOUGHT this month: information only. Buying stock is not a cost until it is served at a booking.
    const stock = sum(movements.filter((m) => m.type === 'in' && m.date.startsWith(key)).map((m) => m.quantity * m.unitCost))
    return { month: key, income: cash, expenses: spent, expenseBreakdown, salaries: paid, stock, bookingRevenue, foodCost, externalIncome: external, profit: bookingRevenue - foodCost + external - spent - paid, weddings: mb.length }
  })

  const monthRow = monthly.find((m) => m.month === ym) ?? { income: 0, expenses: 0, expenseBreakdown: {}, salaries: 0, stock: 0, bookingRevenue: 0, foodCost: 0, externalIncome: 0, profit: 0, weddings: 0 }
  const upcoming = live.filter((b) => b.eventDate >= today).sort((a, b) => a.eventDate.localeCompare(b.eventDate))
  const types = new Map<string, number>()
  live.filter((b) => b.eventDate.startsWith(String(year))).forEach((b) => types.set(b.eventType, (types.get(b.eventType) ?? 0) + 1))

  const loanCalc = loans.map((l) => ({ l, c: calcLoan(l) }))
  // Today's cash IN: booking payments dated today + advances of bookings created today + external income today.
  // Today's cash OUT: expenses today + stock bought today. (Salaries are monthly, so not in the daily figure.)
  const dayIncome = sum(income.filter((x) => x.date === today).map((x) => x.amount))
    + sum(live.map((b) => sum(b.payments.filter((p) => p.date === today).map((p) => p.amount)) + (b.createdAt.startsWith(today) ? b.advancePaid : 0)))
  const dayExpense = sum(expenses.filter((x) => x.date === today).map((x) => x.amount))
    + sum(movements.filter((m) => m.type === 'in' && m.date === today).map((m) => m.quantity * m.unitCost))

  return {
    dailyNetProfit: dayIncome - dayExpense,
    monthIncome: monthRow.income,
    yearIncome: sum(monthly.map((m) => m.income)),
    monthExpenses: monthRow.expenses,
    yearExpenses: sum(monthly.map((m) => m.expenses)),
    monthSalaries: monthRow.salaries,
    monthStock: monthRow.stock,
    yearStock: sum(monthly.map((m) => m.stock)),
    monthBookingRevenue: monthRow.bookingRevenue,
    yearBookingRevenue: sum(monthly.map((m) => m.bookingRevenue)),
    monthFoodCost: monthRow.foodCost,
    yearFoodCost: sum(monthly.map((m) => m.foodCost)),
    monthExternalIncome: monthRow.externalIncome,
    yearExternalIncome: sum(monthly.map((m) => m.externalIncome)),
    yearSalaries: sum(monthly.map((m) => m.salaries)),
    monthProfit: monthRow.profit,
    yearProfit: sum(monthly.map((m) => m.profit)),
    monthWeddings: monthRow.weddings,
    yearWeddings: sum(monthly.map((m) => m.weddings)),
    totalLoanGiven: sum(loanCalc.filter((x) => x.l.type === 'lent').map((x) => x.c.outstanding)),
    totalBorrowed: sum(loanCalc.filter((x) => x.l.type === 'borrowed').map((x) => x.c.outstanding)),
    stockValue: sum(items.map(stockValue)),
    totalEmployees: employees.filter((e) => e.status !== 'inactive').length,
    salaryPaidThisMonth: sum(salaries.filter((s) => s.status === 'paid' && s.month === ym).map((s) => calcSalary(s).net)),
    monthly,
    recentBookings: [...bookings].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5),
    lowStock: items.filter((i) => stockStatus(i) !== 'in_stock').slice(0, 5),
    upcoming: upcoming.slice(0, 5),
    eventDistribution: [...types.entries()].map(([type, count]) => ({ type, count })),
    pendingPayments: sum(live.filter(isRevenueBooking).map((b) => calcBookingTotals({ ...b, guestCount: b.actualGuestCount ?? b.guestCount }).remaining)),
    pendingBookings: bookings.filter((b) => b.status === 'pending').length,
    upcomingGuests: sum(upcoming.map((b) => b.guestCount)),
    todayBookings: live.filter((b) => b.eventDate === today).length,
  }
}