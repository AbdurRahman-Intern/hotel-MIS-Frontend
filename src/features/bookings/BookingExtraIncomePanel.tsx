import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Pencil, Plus, Trash2, X } from 'lucide-react'
import { api } from '@/lib/axios'

type Income = { id: string; bookingId: string; date: string; description: string; amount: number }
type Input = { date: string; description: string; amount: number }
const today = () => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
const money = (n: number) => `AFN ${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`

/** Income is earned by this wedding. It is not a customer payment or a Hawala expense. */
export function BookingExtraIncomePanel({ bookingId, disabled = false }: { bookingId: string; disabled?: boolean }) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ date: today(), description: '', amount: '' })
  const [deleting, setDeleting] = useState<string | null>(null)
  const q = useQuery({
    queryKey: ['booking-extra-incomes', bookingId],
    queryFn: async () => (await api.get<Income[]>(`/bookings/${bookingId}/extra-incomes`)).data,
    enabled: !!bookingId,
  })
  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['booking-extra-incomes', bookingId] }),
      qc.invalidateQueries({ queryKey: ['hawala-report', bookingId] }),
      qc.invalidateQueries({ queryKey: ['profit-loss'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
    ])
  }
  const save = useMutation({
    mutationFn: async () => {
      const payload: Input = { date: form.date, description: form.description.trim(), amount: Number(form.amount) }
      if (!payload.description || !payload.date || !Number.isFinite(payload.amount) || payload.amount <= 0) {
        throw new Error('تاریخ، شرح و مبلغ معتبر وارد کنید.')
      }
      return editing
        ? api.put(`/bookings/${bookingId}/extra-incomes/${editing}`, payload)
        : api.post(`/bookings/${bookingId}/extra-incomes`, payload)
    },
    onSuccess: async () => {
      setOpen(false); setEditing(null); setForm({ date: today(), description: '', amount: '' })
      await refresh()
      toast.success('عاید اضافی ثبت شد')
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : 'ثبت عاید ناموفق بود'),
  })
  const remove = useMutation({
    mutationFn: async (id: string) => api.delete(`/bookings/${bookingId}/extra-incomes/${id}`),
    onSuccess: async () => { setDeleting(null); await refresh(); toast.success('عاید حذف شد') },
    onError: (e: unknown) => { setDeleting(null); toast.error(e instanceof Error ? e.message : 'حذف ناموفق بود') },
  })
  const begin = (item?: Income) => {
    setEditing(item?.id ?? null)
    setForm({ date: item?.date ?? today(), description: item?.description ?? '', amount: item ? String(item.amount) : '' })
    setOpen(true)
  }
  const total = (q.data ?? []).reduce((sum, item) => sum + Number(item.amount), 0)
  return (
    <section className="rounded-xl border border-line bg-white p-5 space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="font-bold text-base">عواید اضافی محفل</h3><p className="text-xs text-muted">عوایدی که در جریان محفل ایجاد می‌شود؛ جدا از حواله مصارف.</p></div>
        {!disabled && <button type="button" className="rounded-lg bg-brand-600 px-4 py-2 text-sm text-white inline-flex items-center gap-2" onClick={() => begin()}><Plus className="size-4"/> افزودن عاید</button>}
      </div>
      {open && !disabled && (
        <form className="grid gap-3 sm:grid-cols-3 rounded-lg bg-slate-50 p-4" onSubmit={e => { e.preventDefault(); save.mutate() }}>
          <label className="text-sm">تاریخ عاید<input required type="date" className="input mt-1 w-full" value={form.date} onChange={e => setForm(v => ({...v, date:e.target.value}))}/></label>
          <label className="text-sm">شرح عاید<input required maxLength={255} className="input mt-1 w-full" value={form.description} onChange={e => setForm(v => ({...v, description:e.target.value}))} placeholder="مثلاً: خدمات اضافی"/></label>
          <label className="text-sm">مبلغ (AFN)<input required type="number" min="0.01" step="0.01" className="input mt-1 w-full" value={form.amount} onChange={e => setForm(v => ({...v, amount:e.target.value}))}/></label>
          <div className="sm:col-span-3 flex gap-2">
            <button type="submit" disabled={save.isPending} className="rounded-lg bg-brand-600 px-4 py-2 text-sm text-white disabled:opacity-50">{save.isPending ? 'در حال ثبت...' : editing ? 'ذخیره تغییرات' : 'ثبت عاید'}</button>
            <button type="button" className="rounded-lg border px-4 py-2 inline-flex items-center gap-1" onClick={() => {setOpen(false);setEditing(null)}}><X className="size-4"/> لغو</button>
          </div>
        </form>
      )}
      {q.isLoading ? <p className="text-sm text-muted">در حال دریافت عواید...</p> : q.isError ? <p className="text-sm text-red-600">خطا در دریافت عواید: {String(q.error)}</p> : (
        <div className="overflow-x-auto"><table className="w-full text-sm text-right"><thead className="bg-slate-50"><tr><th className="p-2">تاریخ</th><th className="p-2">شرح</th><th className="p-2">مبلغ</th><th className="p-2">عملیات</th></tr></thead><tbody>
          {(q.data ?? []).map(item => <tr key={item.id} className="border-t border-line"><td className="p-2" dir="ltr">{item.date}</td><td className="p-2">{item.description}</td><td className="p-2">{money(Number(item.amount))}</td><td className="p-2"><div className="flex gap-2">
            {!disabled && <><button type="button" title="ویرایش" className="p-2 text-blue-700" onClick={() => begin(item)}><Pencil className="size-4"/></button><button type="button" title="حذف" className="p-2 text-red-600" disabled={remove.isPending} onClick={() => setDeleting(item.id)}><Trash2 className="size-4"/></button></>}
          </div></td></tr>)}
          {(q.data ?? []).length === 0 && <tr><td className="p-4 text-muted" colSpan={4}>هنوز عاید اضافی ثبت نشده است.</td></tr>}
        </tbody><tfoot><tr className="border-t font-bold"><td className="p-3" colSpan={2}>مجموع عواید اضافی</td><td className="p-3" colSpan={2}>{money(total)}</td></tr></tfoot></table></div>
      )}
      {deleting && <div role="alertdialog" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm"><p>آیا این عاید حذف شود؟</p><div className="mt-2 flex gap-2"><button className="rounded bg-red-600 px-3 py-2 text-white" disabled={remove.isPending} onClick={() => remove.mutate(deleting)}>تأیید حذف</button><button className="rounded border px-3 py-2" onClick={() => setDeleting(null)}>لغو</button></div></div>}
    </section>
  )
}
