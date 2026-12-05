import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { auditService } from '@/services/audit.service'
import { useAuth } from '@/stores/auth.store'
import { useFormat } from '@/hooks/useFormat'
import { formatDateTime } from '@/lib/formatters'
import { Badge, Button, Card, EmptyState, Field, Input, PageHeader, QueryBoundary, Select, TableShell } from '@/components/ui'
import type { AuditEntry } from '@/types'

/**
 * AuditLogPage  -  who changed what, and when (owner only). Every create / change / delete, payments, completion,
 * cancellation, backups, exports and sign-ins are listed, newest first, with the old and new values.
 * Laravel: GET /api/audit-logs. The list can never be edited from the app.
 */
const TYPES = ['Booking', 'BookingPayment', 'Hall', 'Menu', 'InventoryItem', 'StockMovement', 'Employee', 'SalaryPayment', 'Partner', 'PartnerTransaction', 'Loan', 'LoanRepayment', 'Expense', 'ExternalIncome']
const EVENTS = ['created', 'updated', 'deleted', 'login', 'backup', 'backup_download', 'backup_delete', 'export']
const tone = (e: string) => (e === 'created' ? 'green' : e === 'deleted' ? 'red' : e === 'updated' ? 'blue' : 'gray')

const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))

export function AuditLogPage() {
  const { t } = useTranslation()
  const { lang } = useFormat()
  const tenantId = useAuth((s) => s.user?.tenantId)
  const [f, setF] = useState({ event: '', subjectType: '', q: '', from: '', to: '' })
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<string | null>(null)
  const q = useQuery({ queryKey: ['audit', tenantId, f, page], queryFn: () => auditService.list({ ...f, page, perPage: 25 }), enabled: !!tenantId, staleTime: 0 })
  const change = (patch: Partial<typeof f>) => { setF({ ...f, ...patch }); setPage(1) }
  const rows = q.data?.data ?? []
  const meta = q.data?.meta

  const detail = (r: AuditEntry) => {
    const keys = Array.from(new Set([...Object.keys(r.old ?? {}), ...Object.keys(r.new ?? {})]))
    if (keys.length === 0) return <p className="text-xs text-muted">{t('audit.noDetails')}</p>
    return (
      <table className="w-full text-xs">
        <thead><tr className="text-muted"><th className="py-1 text-start">{t('audit.field')}</th><th className="py-1 text-start">{t('audit.before')}</th><th className="py-1 text-start">{t('audit.after')}</th></tr></thead>
        <tbody>{keys.map((k) => <tr key={k} className="border-t border-line"><td className="py-1 pe-3 font-medium">{k}</td><td className="py-1 pe-3 text-red-700 break-all">{show(r.old?.[k])}</td><td className="py-1 text-emerald-700 break-all">{show(r.new?.[k])}</td></tr>)}</tbody>
      </table>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader title={t('audit.title')} subtitle={t('audit.subtitle')} />
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label={t('common.search')}><Input data-testid="audit-q" value={f.q} onChange={(e) => change({ q: e.target.value })} placeholder={t('audit.searchHint')} /></Field>
          <Field label={t('audit.action')}><Select value={f.event} onChange={(e) => change({ event: e.target.value })}><option value="">{t('common.all')}</option>{EVENTS.map((e) => <option key={e} value={e}>{t(`audit.events.${e}`)}</option>)}</Select></Field>
          <Field label={t('audit.type')}><Select value={f.subjectType} onChange={(e) => change({ subjectType: e.target.value })}><option value="">{t('common.all')}</option>{TYPES.map((x) => <option key={x} value={x}>{t(`audit.types.${x}`)}</option>)}</Select></Field>
          <Field label={t('audit.from')}><Input type="date" value={f.from} onChange={(e) => change({ from: e.target.value })} /></Field>
          <Field label={t('audit.to')}><Input type="date" value={f.to} onChange={(e) => change({ to: e.target.value })} /></Field>
        </div>
      </Card>
      <QueryBoundary queries={[q]}>
        <Card>
          {rows.length === 0 ? <EmptyState title={t('audit.empty')} /> : (
            <TableShell>
              <thead><tr><th className="th">{t('audit.when')}</th><th className="th">{t('audit.who')}</th><th className="th">{t('audit.action')}</th><th className="th">{t('audit.what')}</th><th className="th" /></tr></thead>
              <tbody data-testid="audit-rows">
                {rows.map((r) => (
                  <>
                    <tr key={r.id} className="border-t border-line align-top">
                      <td className="td whitespace-nowrap">{formatDateTime(r.at, lang)}</td>
                      <td className="td">{r.user ?? '—'}</td>
                      <td className="td"><Badge tone={tone(r.event)}>{t(`audit.events.${r.event}`, { defaultValue: r.event })}</Badge></td>
                      <td className="td">{r.subjectType && <span className="text-muted">{t(`audit.types.${r.subjectType}`, { defaultValue: r.subjectType })}: </span>}{r.label ?? ''}</td>
                      <td className="td text-end">{(r.old || r.new) && <Button variant="ghost" aria-label={t('audit.details')} onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}</Button>}</td>
                    </tr>
                    {open === r.id && <tr key={`${r.id}-d`}><td colSpan={5} className="bg-slate-50 px-4 py-3">{detail(r)}</td></tr>}
                  </>))}
              </tbody>
            </TableShell>)}
          {meta && meta.lastPage > 1 && (
            <div className="flex items-center justify-between border-t border-line p-3 text-sm">
              <span className="text-muted">{t('audit.pageOf', { page: meta.page, last: meta.lastPage, total: meta.total })}</span>
              <div className="flex gap-2"><Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('common.previous')}</Button><Button variant="secondary" disabled={page >= meta.lastPage} onClick={() => setPage(page + 1)}>{t('common.next')}</Button></div>
            </div>)}
        </Card>
      </QueryBoundary>
    </div>
  )
}
