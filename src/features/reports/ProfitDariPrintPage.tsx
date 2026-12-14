import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getProfitLoss } from '@/services/profit-loss.service'
import '../bookings/booking-hawala-report.css'

const fmt = (v: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(v ?? 0))
const money = (v: number) => `${fmt(v)} AFN`
/** Print the selected Gregorian financial period. Names are Gregorian months, not Afghan solar month mappings. */
const gregorianMonths = ['جنوری','فبروری','مارچ','اپریل','می','جون','جولای','آگست','سپتمبر','اکتوبر','نومبر','دسمبر']

export function ProfitDariPrintPage() {
  const [params] = useSearchParams()
  const y = Number(params.get('year'))
  const m = params.has('month') ? Number(params.get('month')) : null
  const year = Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : new Date().getFullYear()
  const month = m !== null && Number.isInteger(m) && m >= 1 && m <= 12 ? m : null
  const q = useQuery({ queryKey: ['profit-loss-print', year, month], queryFn: () => getProfitLoss(year, month), staleTime: 0 })
  if (q.isPending) return <p className="p-8">در حال دریافت گزارش عواید و مصارف...</p>
  if (q.isError) return <p className="p-8 text-red-600">گزارش دریافت نشد: {String(q.error)}</p>
  const r = q.data
  const t = r.totals
  const rows: [string,number][] = [
    ['مجموع فاکتور مشتریان (شامل مالیه سالون)',t.bookingRevenue],
    ['منفی: سهم فلمبرداران',-t.vendorShare],
    ['منفی: سهم گل‌سازها',-(t.decorationShare ?? 0)],
    ['جمع: عواید اضافی محفل و سایر عواید هر محفل',t.extras],
    ['منفی: مجموع مصارف حواله‌ها و مواد مصرف‌شده',-t.foodCost],
    ['مفاد ریزرفیشن‌ها',t.bookingsProfit],
    ['جمع: عواید متفرقه',t.externalIncome],
    ['منفی: مصارف عمومی دفتر',-t.expenses],
  ]
  return <main className="wedding-hawala-report mx-auto max-w-5xl bg-white p-6 text-slate-900" dir="rtl" lang="fa-AF">
    <nav className="no-print mb-5 flex flex-wrap justify-between gap-3">
      <Link to="/hotel/profit-loss" className="rounded border px-4 py-2">بازگشت به مفاد و زیان</Link>
      <button onClick={() => window.print()} className="rounded bg-slate-800 px-5 py-2 font-semibold text-white">چاپ / ذخیره به PDF</button>
    </nav>
    <header className="report-heading"><p className="report-eyebrow">سیستم مدیریت هوتل</p><h1>گزارش عواید، مصارف و مفاد</h1><p>{month === null ? `سال ${year}` : `ماه ${gregorianMonths[month-1]} ${year}`} · تاریخ چاپ: {new Date().toLocaleDateString('fa-AF')}</p></header>
    <section className="avoid-break report-summary"><h2 className="report-section-title">نتیجه مالی و طریقه محاسبه</h2>
      <table><tbody>{rows.map(([label,amount],i)=><tr key={i}><td>{label}</td><td>{money(Math.abs(amount))}{amount < 0 ? ' −' : ''}</td></tr>)}
        <tr><td>حقوق پرداخت‌شده (صرف معلومات؛ قبلاً در حواله مصارف اضافی درج شده است)</td><td>{money(t.salaries)}</td></tr>
        <tr className="report-profit"><td>{t.isLoss?'زیان مجموعی':'مفاد مجموعی'}</td><td>{money(Math.abs(t.profit))}</td></tr>
      </tbody></table>
      <p className="report-note">حقوق پرداخت‌شده در این گزارش دوباره از مفاد کسر نمی‌شود؛ چون مطابق روش حسابداری این تالار در حواله مصارف اضافی محفل درج می‌شود. خرید جنس برای گدام تا زمان مصرف آن، به عنوان هزینه محفل محاسبه نمی‌گردد.</p>
    </section>
    <section><h2 className="report-section-title">صورت مفاد هر محفل</h2>
      <table><thead><tr><th>شماره</th><th>مشتری</th><th>تاریخ</th><th>مجموع عاید (شامل عاید اضافی)</th><th>مالیه سالون (شامل در ریزرفیشن)</th><th>عاید اضافی</th><th>مصارف محفل</th><th>مفاد / زیان</th></tr></thead><tbody>
      {r.bookings.map(b=><tr key={b.reference}><td dir="ltr">{b.reference}</td><td>{b.clientName}</td><td dir="ltr">{b.eventDate}</td><td>{money(b.bookedTotal + (b.extrasTotal ?? 0))}</td><td>{money(b.salonTax ?? 0)}</td><td>{money(b.extraIncome ?? 0)}</td><td>{money(b.foodCost)}</td><td>{money(b.remaining)}</td></tr>)}
      {r.bookings.length===0&&<tr><td colSpan={8}>برای این دوره محفل ثبت نشده است.</td></tr>}
      </tbody></table>
    </section>
    {r.expensesByCategory.length > 0 && <section><h2 className="report-section-title">مصارف عمومی دفتر</h2><table><thead><tr><th>نوع مصرف</th><th>مبلغ</th></tr></thead><tbody>{r.expensesByCategory.map(e=><tr key={e.category}><td>{e.category}</td><td>{money(e.amount)}</td></tr>)}</tbody></table></section>}
    <section className="avoid-break report-summary"><h2 className="report-section-title">وضعیت دریافت پول</h2><table><tbody>
      <tr><td>پول دریافت‌شده از مشتریان</td><td>{money(t.received)}</td></tr>
      <tr><td>باقیمانده قابل دریافت از مشتریان</td><td>{money(t.outstanding)}</td></tr>
      <tr><td>خرید اجناس گدام (اطلاعاتی)</td><td>{money(t.stockPurchased)}</td></tr>
    </tbody></table></section>
    <footer className="report-signatures"><div>ترتیب‌کننده گزارش</div><div>مسئول حسابداری</div><div>مدیر هوتل</div></footer>
  </main>
}
