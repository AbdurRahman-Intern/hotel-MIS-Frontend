// Shared domain types. Mirrors the REST resources the future Laravel API should expose.

export type Role = 'super_admin' | 'hotel_owner' | 'hotel_staff'
export type HotelStatus = 'active' | 'suspended'
/** A plan's id. It was a fixed list of three; now the Super Admin can create plans, so any text id is valid. */
export type PlanId = string

export interface User {
  id: string
  name: string
  email: string
  role: Role
  /** null for super_admin. Hotel owners and staff are bound to exactly one tenant. */
  tenantId: string | null
  /** Staff only: what the owner allowed, e.g. ['bookings.view','bookings.manage']. The owner always has everything. */
  permissions?: string[]
  /** true after a generated/reset password: the user must choose their own before using the app. */
  mustChangePassword?: boolean
}

/** A staff login created by the hotel owner (max 3 per hotel). */
export interface StaffUser {
  id: string
  name: string
  email: string
  permissions: string[]
  createdAt?: string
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
  /** % of a booking's service charge that is shared among the eligible staff (default 10). */
  serviceChargePercent?: number
  /** % of photography/videography money that belongs to the vendor (default 50 = half and half). */
  vendorSharePercent?: number
  /** Last day the hotel may use the system (trial / cash subscription). null = no end date. */
  subscriptionEndsAt?: string | null
  /** Days left (negative = ended, null = no end date). */
  daysLeft?: number | null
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
  actualGuestCount: number | null
  hallName: string
  menuId: string
  foodPricePerPerson: number
  photographyPrice: number
  decorationPrice: number
  serviceCharge: number
  otherCharges: number
  salonTax?: number
  discount: number
  advancePaid: number
  /** Additional payments recorded after the advance. */
  payments: { date: string; amount: number; method?: 'cash'; note?: string | null }[]
  /** Cancelled booking: cash given back to the client (the rest of the received money is kept). */
  refundAmount?: number
  cancelReason?: string | null
  status: BookingStatus
  notes: string
  createdAt: string
  /** Set when the event was marked completed. */
  completedAt?: string | null
  /** The photographer / videographer who gets his share of the photography money. */
  vendorName?: string | null
  /** "Extra exchanges" of the event: hall rent, other charges ... (money in). */
  extras?: { label: string; amount: number }[]
  /** DEMO only: the saved staff shares of the service charge (the server keeps them in service_charge_shares). */
  serviceShares?: { employeeId: string; employee: string; amount: number }[]
}

/** What happened to the warehouse when a booking was saved (Laravel: `requisition` in the response). */
export interface RequisitionResult {
  status: 'issued' | 'shortage' | 'draft' | 'none'
  shortages: { name: string; unit: string; required: number; available: number }[]
}

export interface MenuIngredient {
  inventoryItemId: string
  /** Quantity per guest, expressed in the inventory item's unit (e.g. 0.4 kg). */
  perPerson: number
  formulaType?: 'per_guest' | 'per_wedding' | 'guest_range'
  fixedQuantity?: number | null
  ranges?: { minGuests: number; maxGuests: number | null; perPerson: number }[]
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
  /** Extra exchanges (hall rent ...) and the service charge paid to the staff. */
  monthExtras: number
  yearExtras: number
  monthServiceCharge: number
  yearServiceCharge: number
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
  monthly: { month: string; income: number; expenses: number; expenseBreakdown: Record<string, number>; salaries: number; stock: number; bookingRevenue: number; extras: number; foodCost: number; serviceCharge: number; externalIncome: number; profit: number; weddings: number }[]
  recentBookings: Booking[]
  lowStock: InventoryItem[]
  upcoming: Booking[]
  eventDistribution: { type: string; count: number }[]
  pendingPayments: number
  pendingBookings: number
  upcomingGuests: number
  todayBookings: number
}

/** One event's profit or loss, line by line. */
export interface EventProfit {
  /** What the client pays. */
  clientTotal: number
  /** Photography/videography money that belongs to the vendor (50/50 by default). */
  vendorShare: number
  vendorName?: string | null
  decorationShare?: number
  extraIncome?: number
  /** Total event revenue = clientTotal - vendorShare. */
  revenue: number
  extras: { label: string; amount: number }[]
  extrasTotal: number
  foodCost: number
  /** false = the stock was not issued yet, so the food cost is an estimate */
  foodIssued: boolean
  foodItems: { item: string; unit: string; quantity: number; cost: number }[]
  /** Service charge paid to the staff. */
  serviceCharge: number
  serviceShares: { employeeId: string; employee: string; amount: number }[]
  /** true = saved when the event was completed, false = estimate */
  serviceFinal: boolean
  /** Total event expenses = food + service charge. */
  expenses: number
  /** (revenue + extras) - expenses. Negative = loss. */
  profit: number
}

export interface ProfitLossReport {
  period: 'month' | 'year'
  year: number
  month: number | null
  totals: {
    /** What the clients pay (before the vendor's share). */
    bookingRevenue: number
    vendorShare: number
    decorationShare?: number
    /** Total event revenue = clients pay - vendor share. */
    eventRevenue: number
    /** Extra exchanges (hall rent, other charges). */
    extras: number
    foodCost: number
    serviceCharge: number
    /** Total event expenses = food + service charge. */
    eventExpenses: number
    /** (event revenue + extras) - event expenses = the sum of the event profits. */
    eventsProfit: number
    bookingsProfit: number
    externalIncome: number
    /** Office expenses typed by the owner. */
    expenses: number
    /** Base salaries paid (without the service charge). */
    salaries: number
    /** expenses + salaries */
    officeExpenses: number
    costs: number
    /** eventsProfit - officeExpenses (+ external income). Negative = loss. */
    profit: number
    isLoss: boolean
    /** What all active partners get (or lose) together: profit x their share %. */
    partnersShare: number
    /** What stays with the hotel: profit - partnersShare. */
    hotelShare: number
    stockPurchased: number
    /** Cash side, information only. */
    received: number
    outstanding: number
  }
  bookings: {
    reference: string
    clientName: string
    eventDate: string
    status: BookingStatus
    completed: boolean
    guests: number
    bookedTotal: number
    vendorShare: number
    decorationShare?: number
    salonTax?: number
    extraIncome?: number
    vendorName?: string | null
    revenue: number
    extras: { label: string; amount: number }[]
    extrasTotal: number
    received: number
    foodCost: number
    foodIssued: boolean
    foodItems: { item: string; unit: string; quantity: number; cost: number }[]
    serviceCharge: number
    serviceShares: { employeeId: string; employee: string; amount: number }[]
    eventExpenses: number
    /** Profit of this event (negative = loss). */
    profit: number
    /** Old name of `profit`. */
    remaining: number
  }[]
  /** Active partners: profit x share % (negative = his part of a loss). */
  partners: { id: string; name: string; sharePercent: number; amount: number; isLoss: boolean }[]
  externalIncome: { source: string; count: number; amount: number }[]
  expensesByCategory: { category: string; amount: number; entries: { date: string; description: string; amount: number }[] }[]
  salaries: { employee: string; months: number; amount: number }[]
  stockPurchases: { item: string; unit: string; quantity: number; amount: number }[]
}

/** One line of the hotel's audit log (who changed what). */
export interface AuditEntry {
  id: string
  at: string // ISO date-time
  userId: string | number | null
  user: string | null
  event: string // created | updated | deleted | login | backup | export ...
  subjectType: string | null
  subjectId: string | null
  label: string | null
  old: Record<string, unknown> | null
  new: Record<string, unknown> | null
}

export interface AuditFilters { event?: string; subjectType?: string; q?: string; from?: string; to?: string; page?: number; perPage?: number }
export interface AuditPage { data: AuditEntry[]; meta: { page: number; perPage: number; total: number; lastPage: number } }

/** A backup file of the hotel's data. */
export interface BackupInfo { id: string; kind: 'manual' | 'auto' | 'before_delete'; size: number; createdAt: string }
