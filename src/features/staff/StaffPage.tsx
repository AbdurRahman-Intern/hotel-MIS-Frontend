import { useState, type FormEvent } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { staffService, MAX_STAFF, type StaffInput } from '@/services/staff.service'
import { useInvalidate } from '@/hooks/queries'
import { useAuth } from '@/stores/auth.store'
import { AppError } from '@/lib/axios'
import { MODULES } from '@/lib/permissions'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, QueryBoundary, TableShell } from '@/components/ui'
import type { StaffUser } from '@/types'

/**
 * StaffPage  -  the hotel owner creates up to 3 logins for his team and chooses what each one may do.
 * Per module two boxes: "View" (see it) and "Manage" (create / change / delete, includes View).
 * Laravel: /api/staff (spatie/laravel-permission). The server enforces the limit and the permissions.
 */

/** Ready-made sets, so the owner does not tick twelve boxes. */
const PRESETS: Record<string, string[]> = {
  receptionist: ['bookings.manage', 'halls.view', 'menus.view', 'dashboard.view'],
  storekeeper: ['inventory.manage', 'menus.view'],
  accountant: ['expenses.manage', 'income.manage', 'salaries.manage', 'employees.view', 'loans.manage', 'partners.manage', 'reports.view', 'dashboard.view'],
}

const blank: StaffInput = { name: '', email: '', password: '', permissions: [] }

export function StaffPage() {
  const { t } = useTranslation()
  const tenantId = useAuth((s) => s.user?.tenantId)
  const invalidate = useInvalidate()
  const q = useQuery({ queryKey: ['staff', tenantId], queryFn: staffService.list, enabled: !!tenantId, staleTime: 0 })
  const [editing, setEditing] = useState<StaffUser | null>(null)
  const [form, setForm] = useState<StaffInput>(blank)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState<StaffUser | null>(null)

  const errorText = (e: unknown) => e instanceof AppError && ['staff_limit', 'email_taken'].includes(e.message) ? t(`staff.${e.message}`) : e instanceof Error ? e.message : t('errors.generic')

  const save = useMutation({
    mutationFn: () => (editing ? staffService.update(editing.id, { ...form, password: form.password || undefined }) : staffService.create(form)),
    onSuccess: async () => { await q.refetch(); await invalidate('staff'); setOpen(false); toast.success(t('staff.saved')) },
    onError: (e) => setError(errorText(e)),
  })
  const remove = useMutation({
    mutationFn: (id: string) => staffService.remove(id),
    onSuccess: async () => { await q.refetch(); setDeleting(null); toast.success(t('staff.deleted')) },
    onError: (e) => { setDeleting(null); toast.error(errorText(e)) },
  })

  const openForm = (u?: StaffUser) => {
    setEditing(u ?? null)
    setForm(u ? { name: u.name, email: u.email, password: '', permissions: u.permissions } : { ...blank })
    setError(''); setOpen(true)
  }
  const has = (p: string) => form.permissions.includes(p)
  /** Ticking Manage also ticks View; un-ticking View also un-ticks Manage. */
  const toggle = (module: string, level: 'view' | 'manage') => {
    const view = `${module}.view`; const manage = `${module}.manage`
    let next = form.permissions.filter((p) => p !== view && p !== manage)
    const had = { view: has(view), manage: has(manage) }
    if (level === 'manage') { if (!had.manage) next = [...next, view, manage]; else if (had.view) next = [...next, view] }
    else { if (!had.view) next = [...next, view] }
    setForm({ ...form, permissions: next })
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!form.name.trim() || !form.email.includes('@') || (!editing && form.password!.length < 8) || (form.password && form.password.length < 8) || form.permissions.length === 0) {
      setError(t('staff.fillAll')); return
    }
    save.mutate()
  }
  const summary = (u: StaffUser) => MODULES.filter((m) => u.permissions.includes(`${m}.view`) || u.permissions.includes(`${m}.manage`))

  return (
    <>
      <PageHeader title={t('staff.title')} subtitle={t('staff.subtitle', { max: MAX_STAFF })}
        actions={<Button onClick={() => openForm()} disabled={(q.data?.remaining ?? 1) <= 0} data-testid="staff-add"><Plus className="size-4" />{t('staff.add')}</Button>} />
      <QueryBoundary queries={[q]}>
        <Card className="p-4">
          <div className="mb-3 flex items-center gap-2 text-sm">
            <ShieldCheck className="size-4 text-brand-600" />
            <span data-testid="staff-count" className="font-semibold">{q.data?.used ?? 0} / {q.data?.limit ?? MAX_STAFF}</span>
            <span className="text-muted">{(q.data?.remaining ?? 0) > 0 ? t('staff.canAdd', { n: q.data?.remaining }) : t('staff.full')}</span>
          </div>
          {(q.data?.data.length ?? 0) === 0 ? <EmptyState title={t('staff.empty')} description={t('staff.emptyHint')} /> : (
            <TableShell>
              <thead><tr><th className="th">{t('staff.name')}</th><th className="th">{t('staff.email')}</th><th className="th">{t('staff.access')}</th><th className="th" /></tr></thead>
              <tbody>
                {q.data!.data.map((u) => (
                  <tr key={u.id} className="border-t border-line align-top" data-testid="staff-row">
                    <td className="td font-medium">{u.name}</td>
                    <td className="td ltr-isolate">{u.email}</td>
                    <td className="td"><div className="flex flex-wrap gap-1">{summary(u).map((m) => <Badge key={m} tone={u.permissions.includes(`${m}.manage`) ? 'blue' : 'gray'}>{t(`staff.modules.${m}`)} · {t(u.permissions.includes(`${m}.manage`) ? 'staff.manage' : 'staff.view')}</Badge>)}</div></td>
                    <td className="td whitespace-nowrap text-end">
                      <Button variant="ghost" onClick={() => openForm(u)} aria-label={t('common.edit')}><Pencil className="size-4" /></Button>
                      <Button variant="ghost" onClick={() => setDeleting(u)} aria-label={t('common.delete')}><Trash2 className="size-4 text-red-600" /></Button>
                    </td>
                  </tr>))}
              </tbody>
            </TableShell>)}
        </Card>
      </QueryBoundary>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? t('staff.edit') : t('staff.add')} wide
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>{t('common.cancel')}</Button><Button loading={save.isPending} type="submit" form="staff-form">{t('common.save')}</Button></>}>
        <form id="staff-form" onSubmit={submit} className="space-y-4">
          {error && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-sm text-red-700">{error}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('staff.name')} required><Input name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label={t('staff.email')} required><Input name="email" type="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          </div>
          <Field label={t('staff.password')} required={!editing} hint={editing ? t('staff.passwordKeep') : t('staff.passwordHint')}>
            <Input name="password" type="text" dir="ltr" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold">{t('staff.permissions')}</p>
              {Object.entries(PRESETS).map(([k, perms]) => <button key={k} type="button" className="rounded-full border border-line px-2.5 py-0.5 text-xs text-brand-700 hover:bg-brand-50" onClick={() => setForm({ ...form, permissions: perms.flatMap((p) => (p.endsWith('.manage') ? [p, p.replace('.manage', '.view')] : [p])) })}>{t(`staff.presets.${k}`)}</button>)}
              <button type="button" className="text-xs text-muted hover:underline" onClick={() => setForm({ ...form, permissions: [] })}>{t('staff.clear')}</button>
            </div>
            <div className="overflow-hidden rounded-lg border border-line">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-muted"><tr><th className="px-3 py-2 text-start">{t('staff.module')}</th><th className="w-20 px-3 py-2 text-center">{t('staff.view')}</th><th className="w-20 px-3 py-2 text-center">{t('staff.manage')}</th></tr></thead>
                <tbody>
                  {MODULES.map((m) => (
                    <tr key={m} className="border-t border-line">
                      <td className="px-3 py-1.5">{t(`staff.modules.${m}`)}</td>
                      <td className="text-center"><input type="checkbox" aria-label={`${m} view`} data-testid={`perm-${m}-view`} checked={has(`${m}.view`)} onChange={() => toggle(m, 'view')} /></td>
                      <td className="text-center"><input type="checkbox" aria-label={`${m} manage`} data-testid={`perm-${m}-manage`} checked={has(`${m}.manage`)} onChange={() => toggle(m, 'manage')} /></td>
                    </tr>))}
                </tbody>
              </table>
            </div>
            <p className="mt-1 text-xs text-muted">{t('staff.permissionHint')}</p>
          </div>
        </form>
      </Modal>

      <ConfirmDialog open={!!deleting} title={t('staff.deleteTitle')} message={t('staff.deleteMsg', { name: deleting?.name })} confirmLabel={t('common.delete')}
        onConfirm={() => deleting && remove.mutate(deleting.id)} onClose={() => setDeleting(null)} loading={remove.isPending} />
    </>
  )
}
