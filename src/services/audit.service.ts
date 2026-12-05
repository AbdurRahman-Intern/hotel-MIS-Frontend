import { api } from '@/lib/axios'
import { useAuth } from '@/stores/auth.store'
import type { AuditEntry, AuditFilters, AuditPage } from '@/types'

const DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

/** Never put these in the log. */
const HIDDEN = new Set(['passwordHash', 'password', 'tenantId', 'id', 'updatedAt', 'createdAt'])

const clean = (o: Record<string, unknown> | null | undefined) => {
  if (!o) return null
  const out = Object.fromEntries(Object.entries(o).filter(([k]) => !HIDDEN.has(k)))
  return Object.keys(out).length ? out : null
}

/** Human text for a row: reference/name/description, whichever it has. */
function labelOf(row: Record<string, unknown> | undefined): string | null {
  if (!row) return null
  const parts = [row.reference, row.clientName ?? row.fullName ?? row.name ?? row.description ?? row.category].filter(Boolean)
  return parts.length ? parts.join(' - ') : null
}

/** collection name -> singular type name shown in the log */
const TYPE: Record<string, string> = {
  bookings: 'Booking', halls: 'Hall', menus: 'Menu', inventoryItems: 'InventoryItem', stockMovements: 'StockMovement', employees: 'Employee',
  salaryPayments: 'SalaryPayment', partners: 'Partner', loans: 'Loan', expenses: 'Expense', externalIncome: 'ExternalIncome', users: 'User',
}

/**
 * DEMO MODE ONLY: writes one audit line. (With Laravel the server does this for every change, see App\Models\Concerns\Auditable.)
 * Never throws: a logging problem must not stop the real action.
 */
export async function recordAudit(event: string, collection: string | null, row?: Record<string, unknown>, old?: Record<string, unknown> | null, next?: Record<string, unknown> | null, label?: string) {
  if (!DEMO) return
  try {
    const u = useAuth.getState().user
    if (!u || !u.tenantId || (collection && !TYPE[collection])) return
    // on update keep only the fields that really changed
    let o = old ?? null; let n = next ?? null
    if (event === 'updated' && o && n) {
      const keys = Object.keys(n).filter((k) => JSON.stringify(n![k]) !== JSON.stringify(o![k]) && !HIDDEN.has(k))
      if (keys.length === 0) return
      o = Object.fromEntries(keys.map((k) => [k, o![k]])); n = Object.fromEntries(keys.map((k) => [k, n![k]]))
    }
    await api.post('/auditLogs', {
      id: `au-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, tenantId: u.tenantId, at: new Date().toISOString(),
      userId: u.id, user: u.name, event, subjectType: collection ? TYPE[collection] : null, subjectId: (row?.id as string) ?? null,
      label: label ?? labelOf(row ?? (n as Record<string, unknown>) ?? undefined), old: clean(o), new: clean(n),
    })
  } catch { /* ignore */ }
}

export const auditService = {
  /** Laravel: GET /audit-logs?event=&subjectType=&q=&from=&to=&page=&perPage=  (owner only). */
  async list(f: AuditFilters): Promise<AuditPage> {
    const page = f.page ?? 1; const perPage = f.perPage ?? 25
    if (!DEMO) {
      const params = Object.fromEntries(Object.entries({ ...f, page, perPage }).filter(([, v]) => v !== undefined && v !== ''))
      return (await api.get<AuditPage>('/audit-logs', { params })).data
    }
    const tenantId = useAuth.getState().user?.tenantId
    const { data } = await api.get<(AuditEntry & { tenantId: string })[]>('/auditLogs', { params: { tenantId } })
    const q = f.q?.toLowerCase()
    const rows = data
      .filter((r) => (!f.event || r.event === f.event) && (!f.subjectType || r.subjectType === f.subjectType)
        && (!f.from || r.at.slice(0, 10) >= f.from) && (!f.to || r.at.slice(0, 10) <= f.to)
        && (!q || `${r.label ?? ''} ${r.user ?? ''}`.toLowerCase().includes(q)))
      .sort((a, b) => b.at.localeCompare(a.at))
    return { data: rows.slice((page - 1) * perPage, page * perPage), meta: { page, perPage, total: rows.length, lastPage: Math.max(1, Math.ceil(rows.length / perPage)) } }
  },
}
