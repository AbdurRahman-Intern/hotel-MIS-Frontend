import { api, AppError } from '@/lib/axios'
import { recordAudit } from './audit.service'
import { requireTenantId } from '@/stores/auth.store'
import { sha256 } from './auth.service'
import { newId } from './tenant-resource'
import { allPermissions } from '@/lib/permissions'
import type { StaffUser, User } from '@/types'

/**
 * staff.service.ts  -  the hotel owner's team: up to 3 staff logins, each with permissions.
 *
 * LARAVEL MODE: /api/staff (StaffController, permissions stored with spatie/laravel-permission). The server refuses
 *   the 4th user (422 on `limit`) and a taken e-mail (422 on `email`).
 * DEMO MODE: staff are rows of the demo `users` collection with role "hotel_staff" and a `permissions` list.
 *
 * `manage` always includes `view`: saving `bookings.manage` also stores `bookings.view` (same as the server).
 */
const DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

/** At most this many staff users per hotel (config/hotel.php: max_staff_users). */
export const MAX_STAFF = 3

export interface StaffList { data: StaffUser[]; limit: number; used: number; remaining: number }
export interface StaffInput { name: string; email: string; password?: string; permissions: string[] }

/** Keeps valid names only and adds `x.view` for every `x.manage`. */
export function normalizePermissions(names: string[]): string[] {
  const valid = names.filter((n) => allPermissions().includes(n))
  return [...new Set([...valid, ...valid.filter((n) => n.endsWith('.manage')).map((n) => n.replace('.manage', '.view'))])]
}

type DemoRow = User & { passwordHash: string; createdAt?: string }
const present = (r: DemoRow): StaffUser => ({ id: r.id, name: r.name, email: r.email, permissions: r.permissions ?? [], createdAt: r.createdAt })

function translate(e: unknown): never {
  if (e instanceof AppError && e.code === 'validation') {
    if (e.fields?.limit) throw new AppError('validation', 'staff_limit', e.fields)
    if (e.fields?.email) throw new AppError('validation', 'email_taken', e.fields)
  }
  throw e
}

/** DEMO ONLY (Laravel does the same in StaffController::limit): 3 staff at most, and never more than the plan allows (plan maxUsers counts the owner too). */
async function demoLimit(tenantId: string): Promise<number> {
  try {
    const { data: hotel } = await api.get<{ planId: string }>(`/hotels/${tenantId}`)
    const { data: plan } = await api.get<{ maxUsers: number }>(`/plans/${hotel.planId}`)
    return Math.max(0, Math.min(MAX_STAFF, plan.maxUsers - 1))
  } catch { return MAX_STAFF }
}

export const staffService = {
  async list(): Promise<StaffList> {
    if (!DEMO) return (await api.get<StaffList>('/staff')).data
    const tenantId = requireTenantId()
    const { data } = await api.get<DemoRow[]>('/users', { params: { tenantId, role: 'hotel_staff' } })
    const limit = await demoLimit(tenantId)
    return { data: data.map(present), limit, used: data.length, remaining: Math.max(0, limit - data.length) }
  },

  async create(input: StaffInput): Promise<StaffUser> {
    if (!DEMO) {
      try { return (await api.post<StaffUser>('/staff', input)).data } catch (e) { return translate(e) }
    }
    const tenantId = requireTenantId()
    const mine = (await api.get<DemoRow[]>('/users', { params: { tenantId, role: 'hotel_staff' } })).data
    if (mine.length >= (await demoLimit(tenantId))) throw new AppError('validation', 'staff_limit')
    const email = input.email.trim().toLowerCase()
    if ((await api.get<DemoRow[]>('/users', { params: { email } })).data.length) throw new AppError('validation', 'email_taken')
    const row: DemoRow = {
      id: newId('user'), name: input.name.trim(), email, role: 'hotel_staff', tenantId,
      permissions: normalizePermissions(input.permissions), passwordHash: await sha256(input.password ?? ''), createdAt: new Date().toISOString().slice(0, 10),
    }
    await api.post('/users', row)
    void recordAudit('created', null, undefined, null, { permissions: row.permissions }, `Staff user ${row.name} (${row.email})`)
    return present(row)
  },

  async update(id: string, input: Partial<StaffInput>): Promise<StaffUser> {
    if (!DEMO) {
      try { return (await api.patch<StaffUser>(`/staff/${id}`, input)).data } catch (e) { return translate(e) }
    }
    const patch: Partial<DemoRow> = {}
    if (input.name !== undefined) patch.name = input.name.trim()
    if (input.email !== undefined) {
      const email = input.email.trim().toLowerCase()
      const clash = (await api.get<DemoRow[]>('/users', { params: { email } })).data.find((u) => u.id !== id)
      if (clash) throw new AppError('validation', 'email_taken')
      patch.email = email
    }
    if (input.permissions) patch.permissions = normalizePermissions(input.permissions)
    if (input.password) patch.passwordHash = await sha256(input.password)
    return present((await api.patch<DemoRow>(`/users/${id}`, patch)).data)
  },

  async remove(id: string): Promise<void> {
    if (!DEMO) { await api.delete(`/staff/${id}`); return }
    await api.delete(`/users/${id}`)
  },
}
