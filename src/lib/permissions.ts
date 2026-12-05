import type { User } from '@/types'

/**
 * permissions.ts  -  what a hotel STAFF user may see and do. UX only: the real lock is the `module:` middleware
 * in Laravel (spatie/laravel-permission). The owner has everything.
 *
 * One pair per module:  `bookings.view` (see)  and  `bookings.manage` (create / change / delete; includes view).
 * Keep MODULES and READ_ALSO identical to App\Support\Permissions (PHP).
 */
export const MODULES = ['dashboard', 'bookings', 'halls', 'menus', 'inventory', 'employees', 'salaries', 'partners', 'loans', 'income', 'expenses', 'reports'] as const
export type Module = (typeof MODULES)[number]
export type Level = 'view' | 'manage'

/** (Server side) modules whose *.view permission also lets a user READ another module's data: halls/menus/inventory for the booking form, employees for salaries. Pages themselves need the module's own permission. */

export const allPermissions = (): string[] => MODULES.flatMap((m) => [`${m}.view`, `${m}.manage`])

/** Can this user use this module? Owner: always. Staff: needs the permission. `manage` includes `view`. */
export function can(user: User | null | undefined, module: Module, level: Level = 'view'): boolean {
  if (!user) return false
  if (user.role === 'hotel_owner') return true
  if (user.role !== 'hotel_staff') return false
  const p = user.permissions ?? []
  if (level === 'manage') return p.includes(`${module}.manage`)
  return p.includes(`${module}.view`) || p.includes(`${module}.manage`)
}

/** The module a /hotel/... page belongs to. null = owner only (website, settings, team). */
export function moduleForPath(path: string): Module | null | undefined {
  const seg = path.replace(/^\/hotel\/?/, '').split('/')[0]
  switch (seg) {
    case '': case 'dashboard': return 'dashboard'
    case 'bookings': return 'bookings'
    case 'halls': return 'halls'
    case 'menus': return 'menus'
    case 'inventory': return 'inventory'
    case 'employees': return 'employees'
    case 'salaries': return 'salaries'
    case 'partners': return 'partners'
    case 'loans': return 'loans'
    case 'income': return 'income'
    case 'expenses': return 'expenses'
    case 'profit-loss': case 'reports': return 'reports'
    case 'website': case 'settings': case 'staff': case 'audit': case 'data': return null
    default: return undefined
  }
}

/** Is this /hotel/... page open to the user? Staff need the module's own permission (READ_ALSO is for data lists only). */
export const pageAllowed = (user: User | null | undefined, path: string) => {
  if (!user) return false
  if (user.role === 'hotel_owner') return true
  const m = moduleForPath(path)
  if (m === undefined) return true
  return m !== null && can(user, m)
}
