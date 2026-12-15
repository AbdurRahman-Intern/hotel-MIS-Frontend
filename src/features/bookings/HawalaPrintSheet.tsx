import { createPortal } from 'react-dom'
import type { HawalaType } from '@/services/hawala.service'
import './hawala-print.css'

export interface HawalaPrintLine {
  name: string
  unit: string
  quantity: number
  unitPrice: number | null
  cost: number | null
  originalName?: string
}

interface Props {
  type: HawalaType
  description?: string | null
  reference: string
  client: string
  hall: string
  eventDate: string
  shift: 'Day' | 'Night'
  guests: number
  menuName: string
  confirmedAt?: string | null
  confirmed: boolean
  lines: HawalaPrintLine[]
  totalCost: number | null
}

const headings: Record<HawalaType, { fa: string; en: string }> = {
  meat: { fa: 'حواله گوشت', en: 'MEAT REQUISITION' },
  vegetables: { fa: 'حواله سبزیجات', en: 'VEGETABLE REQUISITION' },
  godam: { fa: 'حواله گدام', en: 'WAREHOUSE ISSUE' },
  labaniyat: { fa: 'حواله لبنیات', en: 'DAIRY REQUISITION' },
  extra_expenses: { fa: 'حواله مصارف اضافی', en: 'EXTRA EXPENSE REQUISITION' },
}

const value = (n: number) => new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
}).format(n)

const amount = (n: number) => new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}).format(n)

/** This sheet is rendered outside the application's root, so print CSS can
 * hide the dashboard/sidebar without hiding this document. It never writes
 * formulas, per-person standards, or editable form controls to the paper. */
export function HawalaPrintSheet(props: Props) {
  const heading = headings[props.type]
  const printedDate = new Date().toLocaleDateString('en-GB')
  const issuedDate = props.confirmedAt
    ? new Date(props.confirmedAt).toLocaleDateString('en-GB')
    : '—'

  return createPortal(
    <div className="hawala-print-portal" dir="rtl">
      <article className="hawala-print-document">
        <header className="hawala-print-header">
          <div className="hawala-print-topline">HOTEL MANAGEMENT SYSTEM <span>WEDDING OPERATIONS</span></div>
          <div className="hawala-print-heading-row">
            <div>
              <h1>{heading.fa}</h1>
              <p>{heading.en}</p>
            </div>
            <div className={`hawala-print-status ${props.confirmed ? 'is-confirmed' : 'is-draft'}`}>
              {props.confirmed ? 'تأیید شده / CONFIRMED' : 'پیش‌نویس / DRAFT'}
            </div>
          </div>
        </header>

        <section className="hawala-print-meta" aria-label="Wedding information">
          <div><small>شماره محفل / Booking Ref.</small><strong dir="ltr">{props.reference}</strong></div>
          <div><small>مشتری / Client</small><strong>{props.client}</strong></div>
          <div><small>تالار / Hall</small><strong>{props.hall || '—'}</strong></div>
          <div><small>تاریخ محفل / Event Date</small><strong>{props.eventDate}</strong></div>

{/* Wedding shift: Day or Night */}
<div>
  <small>وقت محفل</small>
  <strong>
    {props.shift === 'Day'
      ? 'تایم اول'
      : props.shift === 'Night'
        ? 'تایم دوم'
        : '—'}
  </strong>
</div>
          <div><small>مهمانان ثبت‌شده / Booked Guests</small><strong dir="ltr">{value(props.guests)}</strong></div>
          <div><small>منو / Menu</small><strong>{props.menuName || '—'}</strong></div>
          <div><small>تاریخ تأیید / Confirmed On</small><strong dir="ltr">{issuedDate}</strong></div>
          <div><small>تاریخ چاپ / Printed On</small><strong dir="ltr">{printedDate}</strong></div>
        </section>

        {props.description?.trim() && (
          <section className="hawala-print-description">
            <h2>شرح حواله / Description</h2>
            <p>{props.description}</p>
          </section>
        )}

        <section className="hawala-print-items" aria-label="Issued ingredients">
          <h2>فهرست اجناس / Item List</h2>
          <table>
            <thead>
              <tr>
                <th className="hawala-print-numeric">#</th>
                <th>نام جنس / Ingredient</th>
                <th className="hawala-print-numeric">مقدار / Qty</th>
                {props.type !== 'extra_expenses' && <th>واحد / Unit</th>}
                <th className="hawala-print-numeric">{props.type === 'extra_expenses' ? 'قیمت / Price' : 'فی واحد / Unit Cost'}</th>
                <th className="hawala-print-numeric">مجموع / Total</th>
              </tr>
            </thead>
            <tbody>
              {props.lines.map((line, index) => (
                <tr key={`${index}-${line.name}`}>
                  <td className="hawala-print-numeric">{index + 1}</td>
                  <td>
                    <strong>{line.name}</strong>
                    {line.originalName && line.originalName !== line.name && (
                      <div className="hawala-print-replaced">بدل از / Replaced: {line.originalName}</div>
                    )}
                  </td>
                  <td className="hawala-print-numeric">{value(line.quantity)}</td>
                  {props.type !== 'extra_expenses' && <td>{line.unit}</td>}
                  <td className="hawala-print-numeric">{line.unitPrice === null ? '—' : amount(line.unitPrice)}</td>
                  <td className="hawala-print-numeric">{line.cost === null ? '—' : amount(line.cost)}</td>
                </tr>
              ))}
              {props.lines.length === 0 && <tr><td colSpan={props.type === 'extra_expenses' ? 5 : 6} className="hawala-print-empty">هیچ جنسی ثبت نشده است / No items available</td></tr>}
            </tbody>
          </table>
        </section>

        <div className="hawala-print-summary">
          <span>مجموع هزینه حواله / TOTAL COST</span>
          <strong dir="ltr">{props.totalCost === null ? '—' : amount(props.totalCost)}</strong>
        </div>
        <p className="hawala-print-money-note">مبالغ به واحد پول سیستم / Amounts in the system's configured currency</p>

        {!props.confirmed && (
          <p className="hawala-print-draft-note">
            پیش‌نویس است — هنوز تأیید نشده و خروج گدام ثبت نگردیده است.
            <span> DRAFT ONLY — Not confirmed. No warehouse issue is recorded by printing.</span>
          </p>
        )}

        <footer className="hawala-print-footer">
          <div><span>تهیه کننده / Prepared By</span><div className="hawala-print-signature" /></div>
          <div><span>{props.type === 'godam' ? 'تحویل دهنده / Issued By' : 'بررسی کننده / Checked By'}</span><div className="hawala-print-signature" /></div>
          <div><span>تأیید کننده / Approved By</span><div className="hawala-print-signature" /></div>
        </footer>
        <div className="hawala-print-bottom">{heading.en} <span>•</span> {props.reference}</div>
      </article>
    </div>,
    document.body,
  )
}
