// Shared domain types. Mirrors the REST resources the future Laravel API should expose.

export type Role = 'super_admin' | 'hotel_owner'
export type HotelStatus = 'active' | 'suspended'
/** A plan's id. It was a fixed list of three; now the Super Admin can create plans, so any text id is valid. */
export type PlanId = string

export interface User {
  id: string
  name: string
  email: string
  role: Role
  /** null for super_admin. Hotel owners are bound to exactly one tenant. */
  tenantId: string | null
}

/** Session as held by the frontend. Real auth (tokens, roles, tenants) belongs to Laravel. */
export interface Session {
  user: User
  token: string
}

export interface Plan {
  id: PlanId
  name: string
  priceMonthly: number
  maxUsers: number
}

/** Platform-wide settings edited by the Super Admin (Laravel: GET/PATCH /platform/settings). */
export interface PlatformSettings {
  platformName: string
  supportEmail: string
  supportPhone: string
  defaultCurrency: 'AFN' | 'USD'
  defaultPlanId: PlanId
  trialDays: number
}

export interface Hotel {
  id: string
  name: string
  slug: string
  ownerName: string
  ownerEmail: string
  phone: string
  address: string
  logoUrl: string | null
  status: HotelStatus
  planId: PlanId
  registeredAt: string // ISO date
  currency: string // ISO 4217, e.g. AFN
  dateFormat: string
  contactEmail: string
}

/** Tenant == Hotel in this prototype. */
export type Tenant = Hotel

interface TenantOwned {
  id: string
  tenantId: string
}

export type BookingStatus = 'draft' | 'pending' | 'confirmed' | 'completed' | 'cancelled'
export type EventType = 'Wedding' | 'Engagement' | 'Reception' | 'Birthday' | 'Corporate' | 'Other'
export type Shift = 'Day' | 'Night'

export interface Booking extends TenantOwned {
  reference: string
  clientName: string
  clientPhone: string
  eventType: EventType
  eventDate: string // ISO date
  shift: Shift
  guestCount: number
  hallName: string
  menuId: string
  foodPricePerPerson: number
  photographyPrice: number
  decorationPrice: number
  serviceCharge: number
  otherCharges: number
  discount: number
  advancePaid: number
  /** Additional payments recorded after the advance. */
  payments: { date: string; amount: number }[]
  status: BookingStatus
  notes: string
  createdAt: string
}

export interface MenuIngredient {
  inventoryItemId: string
  /** Quantity per guest, expressed in the inventory item's unit (e.g. 0.4 kg). */
  perPerson: number
}

export interface Menu extends TenantOwned {
  name: string
  pricePerPerson: number
  ingredients: MenuIngredient[]
}

export interface Hall extends TenantOwned {
  name: string
  capacity: number
}

export type InventoryCategory = 'Grains' | 'Meat' | 'Vegetables' | 'Dairy' | 'Spices' | 'Oil' | 'Beverages' | 'Others'

export interface InventoryItem extends TenantOwned {
  name: string
  category: InventoryCategory
  unit: string
  quantity: number
  minQuantity: number
  unitCost: number
  /** Quantity recorded as spoiled/damaged (cumulative). */
  spoiledQuantity: number
  updatedAt: string
}

export type StockMovementType = 'in' | 'out' | 'spoilage'

export interface StockMovement extends TenantOwned {
  itemId: string
  type: StockMovementType
  quantity: number
  unitCost: number
  date: string
  supplier?: string
  reference: string // invoice no. for stock-in; booking/hawala reference for stock-out
  bookingId?: string
  notes?: string
}

export type EmployeeStatus = 'active' | 'on_leave' | 'inactive'

export interface Employee extends TenantOwned {
  fullName: string
  phone: string
  position: string
  department: string
  employeeType: 'Full Time' | 'Part Time' | 'Contract'
  gender: 'Male' | 'Female'
  salary: number
  joinDate: string
  status: EmployeeStatus
  /** Some employees receive a share of the service charge, others do not. */
  serviceChargeEligible: boolean
  address: string
  idNumber: string
  emergencyContact: string
  notes: string
}

export type SalaryStatus = 'paid' | 'pending'

export interface SalaryPayment extends TenantOwned {
  employeeId: string
  month: string // YYYY-MM
  basicSalary: number
  serviceCharge: number
  advanceDeduction: number
  otherDeduction: number
  paidDate: string | null
  status: SalaryStatus
  notes: string
}

export type PartnerStatus = 'active' | 'inactive'

export interface PartnerTransaction {
  date: string
  type: 'contribution' | 'profit_share' | 'withdrawal'
  amount: number
  note: string
}

export interface Partner extends TenantOwned {
  fullName: string
  phone: string
  email: string
  address: string
  investment: number
  sharePercent: number
  startDate: string
  status: PartnerStatus
  notes: string
  /** Withdrawals are partner account movements, NOT operating expenses. */
  transactions: PartnerTransaction[]
}

export type LoanType = 'borrowed' | 'lent'
export type LoanStatus = 'open' | 'partial' | 'settled'

export interface Loan extends TenantOwned {
  type: LoanType
  party: string
  amount: number
  issueDate: string
  dueDate: string
  repayments: { date: string; amount: number }[]
  notes: string
}

export type PaymentMethod = 'Cash' | 'Bank'
/** Free text: the owner can type any category. The usual ones are only suggestions (see EXPENSE_CATEGORIES). */
export type ExpenseCategory = string

export interface Expense extends TenantOwned {
  date: string
  category: ExpenseCategory
  description: string
  amount: number
  paymentMethod: PaymentMethod
  paidBy: string
  reference: string
  notes: string
}

export type IncomeSource = 'Parking' | 'Recycling' | 'Other'

export interface ExternalIncome extends TenantOwned {
  date: string
  source: IncomeSource
  description: string
  amount: number
  receivedBy: string
  notes: string
}

export interface ActivityLog {
  id: string
  date: string
  message: string
}

export interface PlatformStats {
  totalHotels: number
  activeHotels: number
  suspendedHotels: number
  totalUsers: number
  recentHotels: Hotel[]
  growth: { month: string; hotels: number }[]
  planDistribution: { plan: string; count: number }[]
  activity: ActivityLog[]
}

export interface DashboardStatistics {
  dailyNetProfit: number
  monthIncome: number
  yearIncome: number
  monthExpenses: number
  yearExpenses: number
  /** Net salaries paid. Profit = booking value - food served from stock + external income - expenses - salaries. A negative profit is a LOSS. */
  monthSalaries: number
  yearSalaries: number
  /** Stock bought (stock-in): quantity x unit cost. */
  /** Stock BOUGHT (information only: buying stock is not a cost until it is served at a booking). */
  monthStock: number
  yearStock: number
  /** Booking values (what clients pay), food served from stock, and external income: the parts of the profit. */
  monthBookingRevenue: number
  yearBookingRevenue: number
  monthFoodCost: number
  yearFoodCost: number
  monthExternalIncome: number
  yearExternalIncome: number
  monthProfit: number
  yearProfit: number
  monthWeddings: number
  yearWeddings: number
  totalLoanGiven: number
  totalBorrowed: number
  stockValue: number
  totalEmployees: number
  salaryPaidThisMonth: number
  monthly: { month: string; income: number; expenses: number; expenseBreakdown: Record<string, number>; salaries: number; stock: number; bookingRevenue: number; foodCost: number; externalIncome: number; profit: number; weddings: number }[]
  recentBookings: Booking[]
  lowStock: InventoryItem[]
  upcoming: Booking[]
  eventDistribution: { type: string; count: number }[]
  pendingPayments: number
  pendingBookings: number
  upcomingGuests: number
  todayBookings: number
}

/** What happened to the warehouse when a booking was saved (the server or the demo does this automatically). */
export interface RequisitionResult {
  /** issued = items taken out of stock; shortage = not enough stock, nothing taken; draft/none = nothing to take */
  status: 'issued' | 'shortage' | 'draft' | 'none'
  shortages: { name: string; unit: string; required: number; available: number }[]
}

/**
 * Detailed profit / loss for one month or one year (GET /reports/profit-loss).
 *   per booking:   remaining = booking value - food served from stock (at stock price)
 *   bookingsProfit = sum of what remains of every booking
 *   profit         = bookingsProfit + external income - expenses - salaries     (negative = loss)
 * Stock BOUGHT is shown for information only.
 */
export interface ProfitLossReport {
  period: 'month' | 'year'
  year: number
  month: number | null
  totals: {
    bookingRevenue: number
    foodCost: number
    bookingsProfit: number
    externalIncome: number
    expenses: number
    salaries: number
    /** expenses + salaries */
    costs: number
    profit: number
    isLoss: boolean
    stockPurchased: number
    /** Cash side, information only. */
    received: number
    outstanding: number
  }
  bookings: {
    reference: string
    clientName: string
    eventDate: string
    guests: number
    bookedTotal: number
    received: number
    foodCost: number
    /** false = the stock was not issued yet, so the food cost is an estimate */
    foodIssued: boolean
    foodItems: { item: string; unit: string; quantity: number; cost: number }[]
    remaining: number
  }[]
  externalIncome: { source: string; count: number; amount: number }[]
  expensesByCategory: { category: string; amount: number; entries: { date: string; description: string; amount: number }[] }[]
  salaries: { employee: string; months: number; amount: number }[]
  stockPurchases: { item: string; unit: string; quantity: number; amount: number }[]
}
