import { api, AppError } from '@/lib/axios'
import { tenantResource } from './tenant-resource'
import type { Employee, Expense, ExternalIncome, Loan, Partner, PartnerTransaction, SalaryPayment } from '@/types'

const DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

const employees = tenantResource<Employee>('employees', 'emp')
export const employeeService = {
  getEmployees: employees.list,
  getEmployee: employees.get,
  createEmployee: employees.create,
  updateEmployee: employees.update,
  deleteEmployee: employees.remove,
}

const salaries = tenantResource<SalaryPayment>(DEMO ? 'salaryPayments' : 'salary-payments', 'sal')
export const salaryService = {
  getPayments: salaries.list,
  createPayment: salaries.create,
  updatePayment: salaries.update,
  deletePayment: salaries.remove,
}

const partners = tenantResource<Partner>('partners', 'par')
/** Business rule (same as Laravel's PartnerController): the shares of all ACTIVE partners together can not be more than 100%. */
async function assertShares(next: { status?: string; sharePercent?: number }, id?: string) {
  if (!DEMO) return
  const all = await partners.list()
  const current = id ? all.find((p) => p.id === id) : undefined
  if ((next.status ?? current?.status ?? 'active') !== 'active') return
  const others = all.filter((p) => p.status === 'active' && p.id !== id).reduce((a, p) => a + p.sharePercent, 0)
  if (others + (next.sharePercent ?? current?.sharePercent ?? 0) > 100.0001) throw new AppError('validation', 'share_over_100', { sharePercent: [String(others)] })
}

export const partnerService = {
  getPartners: partners.list,
  getPartner: partners.get,
  createPartner: async (input: Parameters<typeof partners.create>[0]) => { await assertShares(input); return partners.create(input) },
  updatePartner: async (id: string, patch: Parameters<typeof partners.update>[1]) => { await assertShares(patch, id); return partners.update(id, patch) },
  deletePartner: partners.remove,
  async addTransaction(partner: Partner, transaction: PartnerTransaction): Promise<Partner> {
    if (DEMO) return partners.update(partner.id, { transactions: [...partner.transactions, transaction] })
    const { data } = await api.post<Partner>(`/partners/${partner.id}/transactions`, transaction)
    return data
  },
}

const loans = tenantResource<Loan>('loans', 'loan')
export const loanService = {
  getLoans: loans.list,
  createLoan: loans.create,
  deleteLoan: loans.remove,
  async addRepayment(loan: Loan, repayment: Loan['repayments'][number]): Promise<Loan> {
    if (DEMO) return loans.update(loan.id, { repayments: [...loan.repayments, repayment] })
    const { data } = await api.post<Loan>(`/loans/${loan.id}/repayments`, repayment)
    return data
  },
}

const expenses = tenantResource<Expense>('expenses', 'exp')
export const expenseService = {
  getExpenses: expenses.list,
  getExpense: expenses.get,
  createExpense: expenses.create,
  updateExpense: expenses.update,
  deleteExpense: expenses.remove,
}

const income = tenantResource<ExternalIncome>(DEMO ? 'externalIncome' : 'external-income', 'inc')
export const incomeService = {
  getIncome: income.list,
  createIncome: income.create,
  updateIncome: income.update,
  deleteIncome: income.remove,
}
