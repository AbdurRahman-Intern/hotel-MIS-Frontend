import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { hawalaService } from '@/services/hawala.service'
import './booking-hawala-report.css'
const n=(x:number)=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2,minimumFractionDigits:2}).format(x)
const labels:Record<string,string>={meat:'Meat / گوشت',vegetables:'Vegetables / سبزیجات',godam:'Godam / گدام',labaniyat:'Labaniyat / لبنیات',extra_expenses:'Extra Expenses / مصارف اضافی'}
export function BookingHawalaReportPage(){
  const {id=''}=useParams()
  const q=useQuery({queryKey:['hawala-report',id],queryFn:()=>hawalaService.report(id),enabled:!!id})
  if(q.isLoading) return <p className="p-8">Loading wedding Hawala report...</p>
  if(q.isError || !q.data) return <p className="p-8 text-red-600">Could not load report: {String(q.error)}</p>
  const r=q.data;const b=r.booking
  return <main className="wedding-hawala-report mx-auto max-w-5xl space-y-6 p-6 bg-white text-slate-900">
    <div className="no-print flex items-center justify-between"><Link to={`/hotel/bookings/${id}/hawala`} className="underline">Back to Hawala</Link><button className="rounded bg-slate-800 px-4 py-2 text-white" onClick={()=>window.print()}>Print A4 Report</button></div>
    <header className="border-b-2 border-slate-700 pb-5 text-center"><p className="text-xs tracking-widest">HOTEL MANAGEMENT SYSTEM</p><h1 className="text-2xl font-bold">WEDDING HAWALA & PROFIT REPORT</h1><p>گزارش حواله‌ها، مصارف اضافی و مفاد محفل</p></header>
    <section className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
      <div><small>Booking Reference</small><p className="font-bold">{b.reference}</p></div><div><small>Client</small><p className="font-bold">{b.clientName}</p></div><div><small>Event Date</small><p className="font-bold">{b.eventDate}</p></div><div><small>Guests / Actual</small><p className="font-bold">{b.guestCount} / {b.actualGuestCount ?? '—'}</p></div>
    </section>
    <h2 className="text-lg font-bold border-b pb-2">Confirmed Hawalas and Extra Issues</h2>
    {r.hawalas.map((h,i)=><section key={h.id} className="avoid-break space-y-2">
      <div className="flex justify-between font-semibold bg-slate-100 p-2"><span>{i+1}. {labels[h.type]??h.type} — {h.kind==='extra'?'EXTRA ISSUE':'STANDARD'}</span><span>{h.confirmed_at?.slice(0,10)??''}</span></div>
      <table className="w-full text-sm"><thead><tr><th>#</th><th>Ingredient / جنس</th><th>Quantity</th><th>Unit</th><th>Unit Price</th><th>Cost</th></tr></thead><tbody>
      {h.lines.map((l,j)=><tr key={j}><td>{j+1}</td><td>{l.name}{l.originalName&&l.originalName!==l.name?` (replaced ${l.originalName})`:''}{(l as typeof l & {added?:boolean}).added?' (added)':''}</td><td>{n(l.quantity)}</td><td>{l.unit}</td><td>{n(Number(l.unitPrice??0))}</td><td>{n(Number(l.cost??0))}</td></tr>)}
      <tr className="font-bold"><td colSpan={5}>Hawala total</td><td>{n(h.total_cost)}</td></tr></tbody></table>
    </section>)}
    {!r.hawalas.length&&<p>No confirmed Hawalas yet.</p>}
    <section className="avoid-break space-y-2"><h2 className="font-bold border-b pb-2">Booking Revenue, Costs and Profit / عواید و مفاد</h2>
    <table className="w-full text-sm"><tbody>
    <tr><td>Booking revenue (includes actual guest billing when recorded)</td><td>{n(b.revenue)}</td></tr>
    <tr><td>Standard Hawala totals (information)</td><td>{n(r.standardHawalaTotal)}</td></tr>
    <tr><td>Extra Hawala totals (information)</td><td>{n(r.extraHawalaTotal)}</td></tr>
    <tr className="font-bold"><td>Total material / Hawala cost (without double-counting Godam)</td><td>{n(r.totalCost)}</td></tr>
    <tr className="font-bold"><td>Booking profit / loss</td><td>{n(r.profit)}</td></tr>
    <tr><td>Customer payments received</td><td>{n(b.received)}</td></tr>
    <tr><td>Customer remaining balance</td><td>{n(b.remaining)}</td></tr>
    </tbody></table></section>
    <p className="text-xs text-slate-600">{r.note} Unissued regular Godam formula amounts may still be estimates. Currency is your system currency.</p>
    <footer className="grid grid-cols-3 gap-6 pt-12 text-center text-xs"><span className="border-t pt-2">Prepared by</span><span className="border-t pt-2">Warehouse / Checked by</span><span className="border-t pt-2">Approved by</span></footer>
  </main>
}
