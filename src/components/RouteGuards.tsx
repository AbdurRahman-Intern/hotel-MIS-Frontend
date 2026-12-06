import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { MODULES, can, pageAllowed } from '@/lib/permissions'
import { useAuth } from '@/stores/auth.store'
import type { Role } from '@/types'

export const homeFor = (role: Role) => (role === 'super_admin' ? '/super-admin/dashboard' : role === 'hotel_staff' ? '/hotel' : '/hotel/dashboard')

/**
 * Client-side guard for UX only. It is NOT a security boundary: a user controls their browser.
 * The real checks are on the server for every API request (EnsureRole, EnsureModule, tenant scope, subscription check).
 */
export function RequireRole({ role, roles }: { role?: Role; roles?: Role[] }) {
  const user = useAuth((s) => s.user)
  const location = useLocation()
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (!(roles ?? [role]).includes(user.role)) return <Navigate to="/unauthorized" replace />
  if (user.mustChangePassword) return <Navigate to="/change-password" replace /> // generated password: choose your own first
  return <Outlet />
}

/** Hotel pages: a staff user only gets the modules the owner allowed (the owner gets all). UX only, Laravel enforces it. */
export function RequirePermission() {
  const user = useAuth((s) => s.user)
  const { pathname } = useLocation()
  if (!pageAllowed(user, pathname)) return <Navigate to="/unauthorized" replace />
  return <Outlet />
}

/** /hotel -> the dashboard, or the first page the staff user may open. */
export function HotelHome() {
  const user = useAuth((s) => s.user)
  const first = MODULES.find((m) => can(user, m))
  const to = first === 'reports' ? 'profit-loss' : first ?? 'dashboard'
  return <Navigate to={`/hotel/${first ? to : 'dashboard'}`} replace />
}

export function RedirectIfAuthed() {
  const user = useAuth((s) => s.user)
  if (user) return <Navigate to={homeFor(user.role)} replace />
  return <Outlet />
}
