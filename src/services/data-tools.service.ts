import { zipSync, strToU8 } from 'fflate'
import { api } from '@/lib/axios'
import { useAuth } from '@/stores/auth.store'
import type { BackupInfo } from '@/types'
import { recordAudit } from './audit.service'

const DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

/** The datasets of the export (CSV files). In demo mode they are read from the browser data, with Laravel from the server. */
export const DATASETS = ['bookings', 'booking_payments', 'halls', 'menus', 'inventory_items', 'stock_movements', 'employees', 'salary_payments', 'partners', 'loans', 'expenses', 'external_income'] as const
export type Dataset = (typeof DATASETS)[number]

/** demo collection behind each dataset */
const COLLECTION: Record<Dataset, string> = {
  bookings: 'bookings', booking_payments: 'bookings', halls: 'halls', menus: 'menus', inventory_items: 'inventoryItems', stock_movements: 'stockMovements',
  employees: 'employees', salary_payments: 'salaryPayments', partners: 'partners', loans: 'loans', expenses: 'expenses', external_income: 'externalIncome',
}

const tenant = () => useAuth.getState().user?.tenantId as string

/** Starts a browser download of a file. */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** CSV text with a UTF-8 BOM (Excel shows Dari correctly). A cell that starts with = + - @ gets a quote in front so Excel can not run it as a formula. */
export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return '﻿'
  const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))))
  const cell = (v: unknown) => {
    let s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)
    if (s && /^[=+\-@]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '﻿' + [keys.join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\r\n')
}

async function demoRows(dataset: Dataset): Promise<Record<string, unknown>[]> {
  const { data } = await api.get<Record<string, unknown>[]>(`/${COLLECTION[dataset]}`, { params: { tenantId: tenant() } })
  const rows = data.map(({ tenantId: _t, ...r }) => { void _t; return r })
  if (dataset === 'booking_payments') {
    return rows.flatMap((b) => [
      { bookingReference: b.reference, date: b.eventDate, amount: b.advancePaid, method: 'cash', note: 'advance' },
      ...((b.payments as { date: string; amount: number }[] | undefined) ?? []).map((p) => ({ bookingReference: b.reference, ...p, method: 'cash' })),
    ])
  }
  return rows
}

export const dataTools = {
  // ---------------------------------------------------------------- backups
  /** Laravel: GET /backups */
  async listBackups(): Promise<BackupInfo[]> {
    if (!DEMO) return (await api.get<{ data: BackupInfo[] }>('/backups')).data.data
    const { data } = await api.get<(BackupInfo & { tenantId: string; payload?: string })[]>('/backups', { params: { tenantId: tenant() } })
    return data.map(({ tenantId: _t, payload: _p, ...b }: BackupInfo & { tenantId: string; payload?: string }) => { void _t; void _p; return b as BackupInfo }).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  },

  /** Laravel: POST /backups. Demo: a JSON snapshot of the hotel's data is kept in the browser. */
  async createBackup(): Promise<BackupInfo> {
    if (!DEMO) return (await api.post<BackupInfo>('/backups')).data
    const tables: Record<string, unknown[]> = {}
    for (const d of DATASETS) if (d !== 'booking_payments') tables[COLLECTION[d]] = await demoRows(d)
    const payload = JSON.stringify({ version: 1, createdAt: new Date().toISOString(), tables })
    const row = { id: `bu-${Date.now().toString(36)}`, tenantId: tenant(), kind: 'manual' as const, size: new Blob([payload]).size, createdAt: new Date().toISOString(), payload }
    await api.post('/backups', row)
    void recordAudit('backup', null, undefined, null, null, 'Backup created')
    const { payload: _p, tenantId: _t, ...info } = row; void _p; void _t
    return info
  },

  /** Laravel: GET /backups/{id}/download (a .json.gz file). */
  async downloadBackup(b: BackupInfo): Promise<void> {
    if (!DEMO) {
      const res = await api.get<Blob>(`/backups/${b.id}/download`, { responseType: 'blob' })
      saveBlob(res.data, `backup-${b.createdAt.slice(0, 10)}.json.gz`)
      return
    }
    const { data } = await api.get<{ payload: string }>(`/backups/${b.id}`)
    saveBlob(new Blob([data.payload], { type: 'application/json' }), `backup-${b.createdAt.slice(0, 10)}.json`)
    void recordAudit('backup_download', null, undefined, null, null, 'Backup downloaded')
  },

  /** Laravel: DELETE /backups/{id} */
  async deleteBackup(id: string): Promise<void> {
    await api.delete(`/backups/${id}`)
    if (DEMO) void recordAudit('backup_delete', null, undefined, null, null, 'Backup deleted')
  },

  // ---------------------------------------------------------------- export
  /** One CSV file. Laravel: GET /export/{dataset} */
  async exportCsv(dataset: Dataset): Promise<void> {
    if (!DEMO) {
      const res = await api.get<Blob>(`/export/${dataset}`, { responseType: 'blob' })
      saveBlob(res.data, `${dataset}-${new Date().toISOString().slice(0, 10)}.csv`)
      return
    }
    saveBlob(new Blob([toCsv(await demoRows(dataset))], { type: 'text/csv;charset=utf-8' }), `${dataset}-${new Date().toISOString().slice(0, 10)}.csv`)
    void recordAudit('export', null, undefined, null, null, `Exported ${dataset} (CSV)`)
  },

  /** Everything in one ZIP. Laravel: GET /export */
  async exportAll(): Promise<void> {
    const day = new Date().toISOString().slice(0, 10)
    if (!DEMO) {
      const res = await api.get<Blob>('/export', { responseType: 'blob', timeout: 60000 })
      saveBlob(res.data, `hotel-data-${day}.zip`)
      return
    }
    const files: Record<string, Uint8Array> = {}
    for (const d of DATASETS) files[`${d}.csv`] = strToU8(toCsv(await demoRows(d)))
    saveBlob(new Blob([zipSync(files) as BlobPart], { type: 'application/zip' }), `hotel-data-${day}.zip`)
    void recordAudit('export', null, undefined, null, null, 'All data exported (ZIP)')
  },
}
