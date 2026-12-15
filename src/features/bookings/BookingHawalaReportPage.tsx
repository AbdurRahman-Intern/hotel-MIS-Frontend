import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { hawalaService } from '@/services/hawala.service'
import './booking-hawala-report.css'

const fmt = (value: number | string | null | undefined) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(value ?? 0))
const money = (value: number | string | null | undefined) => `${fmt(value)} AFN`
const labels: Record<string, string> = {
  meat: 'گوشت', vegetables: 'سبزیجات', godam: 'گدام',
  labaniyat: 'لبنیات', extra_expenses: 'مصارف اضافی',
}

/** A4 document for ONE wedding. Browser Print > Save as PDF exports the Dari report. */
export function BookingHawalaReportPage() {
  const { id = '' } = useParams()
  const q = useQuery({ queryKey: ['hawala-report', id], queryFn: () => hawalaService.report(id), enabled: !!id })
  if (q.isLoading) return <p className="p-8">در حال دریافت گزارش محفل...</p>
  if (q.isError || !q.data) return <p className="p-8 text-red-600">گزارش دریافت نشد: {String(q.error)}</p>
  const r = q.data
  const b = r.booking
  const profit = Number(r.profit)
  const today = new Date().toLocaleDateString('fa-AF')
  return (
    <main className="wedding-hawala-report mx-auto max-w-5xl bg-white text-slate-900 p-6" dir="rtl" lang="fa-AF">
      <nav className="no-print mb-5 flex flex-wrap items-center justify-between gap-2">
        <Link className="rounded border px-4 py-2 text-sm" to={`/hotel/bookings/${id}`}>بازگشت به معلومات محفل</Link>
        <button type="button" className="rounded bg-slate-800 px-5 py-2 text-sm font-bold text-white" onClick={() => window.print()}>چاپ گزارش / ذخیره PDF</button>
      </nav>
      <header className="report-heading">
        <p className="report-eyebrow">سیستم مدیریت هوتل و تالار محافل</p>
        <h1>گزارش تفصیلی مصارف و مفاد محفل</h1>
        <p>حواله‌های اصلی، حواله‌های اضافی و نتیجه مالی</p>
      </header>
      <section className="report-meta">
        <div><small>شماره ریزرفیشن</small><strong dir="ltr">{b.reference}</strong></div>
        <div><small>نام مشتری</small><strong>{b.clientName}</strong></div>
        <div><small>تاریخ محفل</small><strong dir="ltr">{b.eventDate}</strong></div>
        <div><small>تعداد مهمانان ثبت‌شده</small><strong>{fmt(b.guestCount)}</strong></div>
        <div><small>تعداد واقعی مهمانان</small><strong>{b.actualGuestCount == null ? 'ثبت نشده' : fmt(b.actualGuestCount)}</strong></div>
        <div><small>تاریخ تهیه گزارش</small><strong>{today}</strong></div>
      </section>
      <h2 className="report-section-title">فهرست حواله‌ها و اجناس مصرف‌شده</h2>
      {r.hawalas.map((h, i) => (
        <section key={h.id} className="report-hawala avoid-break">
          <div className="report-hawala-head"><strong>{i + 1}. حواله {labels[h.type] ?? h.type} — {h.kind === 'extra' ? 'اضافی' : 'اصلی'}</strong><span dir="ltr">{h.confirmed_at?.slice(0, 10) ?? '—'}</span></div>
          {h.description && <p className="report-hawala-description"><strong>شرح حواله:</strong> {h.description}</p>}
          <table><thead><tr><th>شماره</th><th>نام جنس / شرح مصرف</th><th>مقدار</th>{h.type !== 'extra_expenses' && <th>واحد</th>}<th>{h.type === 'extra_expenses' ? 'قیمت' : 'قیمت فی واحد'}</th><th>مبلغ مجموعی</th></tr></thead><tbody>
            {h.lines.map((l, j) => (<tr key={j}>
              <td>{j + 1}</td><td>{l.name}{l.originalName && l.originalName !== l.name ? <small className="block text-slate-500">بدل از: {l.originalName}</small> : null}</td>
              <td>{fmt(l.quantity)}</td>{h.type !== 'extra_expenses' && <td>{l.unit}</td>}
              <td>{money(l.unitPrice)}</td><td>{money(l.cost)}</td>
            </tr>))}
            <tr className="report-total"><td colSpan={h.type === 'extra_expenses' ? 4 : 5}>مجموع حواله</td><td>{money(h.total_cost)}</td></tr>
          </tbody></table>
        </section>
      ))}
      <section className="avoid-break report-hawala">
        <h2 className="report-section-title">فهرست عواید اضافی این محفل</h2>
        <table><thead><tr><th>شماره</th><th>تاریخ</th><th>شرح عاید</th><th>مبلغ</th></tr></thead><tbody>
          {(r.extraIncomes ?? []).map((item, index) => <tr key={item.id}><td>{index+1}</td><td dir="ltr">{item.date}</td><td>{item.description}</td><td>{money(item.amount)}</td></tr>)}
          {(r.extraIncomes ?? []).length === 0 && <tr><td colSpan={4}>عاید اضافی ثبت نشده است.</td></tr>}
          <tr className="report-total"><td colSpan={3}>مجموع عواید اضافی</td><td>{money(r.extraIncomeTotal ?? 0)}</td></tr>
        </tbody></table>
      </section>
      {r.hawalas.length === 0 && <p className="report-empty">تا اکنون هیچ حواله تأییدشده‌ای برای این محفل ثبت نشده است.</p>}
      <section className="avoid-break report-summary">
        <h2 className="report-section-title">خلاصه عواید، مصارف و مفاد محفل</h2>
        <table><tbody>
          <tr><td>ارزش مجموعی ریزرفیشن (شامل مالیه سالون)</td><td>{money(b.revenue)}</td></tr>
          <tr><td>مجموع فاکتور مشتری (شامل مالیه سالون)</td><td>{money(b.clientTotal ?? b.revenue)}</td></tr>
          <tr><td>سهم فلمبردار (۵۰٪)</td><td>{money(b.photographyVendorShare ?? 0)}</td></tr>
          <tr><td>سهم گل‌ساز (۵۰٪)</td><td>{money(b.decorationVendorShare ?? 0)}</td></tr>
          <tr><td>مالیه سالون (جزء ارزش ریزرفیشن)</td><td>{money(b.salonTax ?? 0)}</td></tr>
          <tr><td>عواید فرعی ریزرفیشن (کرایه و سایر عواید)</td><td>{money(r.eventExtrasTotal ?? 0)}</td></tr>
          <tr><td>عواید اضافی محفل</td><td>{money(r.extraIncomeTotal ?? 0)}</td></tr>
          <tr><td>مجموع عواید برای محاسبه مفاد</td><td>{money(b.revenue + (r.eventExtrasTotal ?? 0) + (r.extraIncomeTotal ?? 0))}</td></tr>
          <tr><td>مجموع حواله‌های اصلی (اطلاعاتی)</td><td>{money(r.standardHawalaTotal)}</td></tr>
          <tr><td>مجموع حواله‌های اضافی (اطلاعاتی)</td><td>{money(r.extraHawalaTotal)}</td></tr>
          <tr><td>مجموع مصارف محفل، بدون محاسبه تکراری گدام</td><td>{money(r.totalCost)}</td></tr>
          <tr className="report-profit"><td>{profit < 0 ? 'زیان محفل' : 'مفاد خالص محفل (قبل از مصارف عمومی دفتر)'}</td><td>{money(Math.abs(profit))}</td></tr>
          <tr><td>مجموع پول دریافت‌شده از مشتری</td><td>{money(b.received)}</td></tr>
          <tr><td>باقیمانده حساب مشتری</td><td>{money(b.remaining)}</td></tr>
        </tbody></table>
        <p className="report-note">یادداشت: مفاد = ارزش ریزرفیشن + عواید اضافی محفل − مصارف محفل. حقوقی که در حواله مصارف اضافی ثبت شده، دوباره کسر نمی‌شود. قیمت‌های تخمینی گدام تا زمان تأیید حواله امکان تغییر دارند. دریافت پول مشتری جدا از مفاد محاسبه می‌شود.</p>
      </section>
      <footer className="report-signatures"><div>ترتیب‌کننده</div><div>مسئول حسابداری</div><div>تأییدکننده</div></footer>
      <div className="report-bottom" dir="ltr">{b.reference} · HOTEL MANAGEMENT SYSTEM</div>
    </main>
  )
}
