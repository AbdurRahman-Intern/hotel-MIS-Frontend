import { Banknote, CalendarCheck, Globe, HandCoins, LayoutDashboard, Package, Receipt, Settings, FileBarChart, Scale, UserCog, Users, Wallet , Building2, UtensilsCrossed, ShieldCheck, History, DatabaseBackup } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AppShell, type NavItem } from './AppShell'
import { useOwnHotel } from '@/hooks/useOwnHotel'
import { useAuth } from '@/stores/auth.store'
import { pageAllowed } from '@/lib/permissions'

const allNav: NavItem[] = [
  { key: 'dashboard', to: '/hotel/dashboard', icon: LayoutDashboard },
  { key: 'bookings', to: '/hotel/bookings', icon: CalendarCheck, children: [{ key: 'allBookings', to: '/hotel/bookings' }, { key: 'addBooking', to: '/hotel/bookings/new' }, { key: 'calendar', to: '/hotel/bookings/calendar' }, { key: 'hawala', to: '/hotel/bookings/hawala' }] },
  { key: 'inventory', to: '/hotel/inventory', icon: Package, children: [{ key: 'stockItems', to: '/hotel/inventory' }, { key: 'stockIn', to: '/hotel/inventory/stock-in' }, { key: 'stockOut', to: '/hotel/inventory/stock-out' }] },
  { key: 'employees', to: '/hotel/employees', icon: Users },
  { key: 'salaries', to: '/hotel/salaries', icon: Wallet },
  { key: 'loans', to: '/hotel/loans', icon: HandCoins },
  { key: 'partners', to: '/hotel/partners', icon: UserCog },
  { key: 'income', to: '/hotel/income', icon: Banknote },
  { key: 'expenses', to: '/hotel/expenses', icon: Receipt },
  { key: 'profitLoss', to: '/hotel/profit-loss', icon: Scale },
  { key: 'reports', to: '/hotel/reports', icon: FileBarChart },
  { key: 'website', to: '/hotel/website', icon: Globe },
  { key: 'settings', to: '/hotel/settings', icon: Settings },
  { key: 'staff', to: '/hotel/staff', icon: ShieldCheck },
  { key: 'audit', to: '/hotel/audit', icon: History },
  { key: 'data', to: '/hotel/data', icon: DatabaseBackup },
  { key: 'halls',to: '/hotel/halls', icon: Building2},
  { key: 'menus', to: '/hotel/menus', icon: UtensilsCrossed},
]

export function HotelOwnerLayout() {
  const { t } = useTranslation();
  // Workspace identity comes from the tenant bound to the session, never from the URL.
  const { data: hotel } = useOwnHotel();
  const user = useAuth((s) => s.user);
  // Staff only see the pages the owner allowed (the owner sees all, including Team).
  const nav = allNav.filter((n) => pageAllowed(user, n.to));
  return (
    <AppShell
      nav={nav}
      accent="brand"
      brandTitle={hotel?.name ?? "…"}
      brandSubtitle={t("hotel.workspace")}
      brandLogo={hotel?.logoUrl}
      banner={hotel?.daysLeft != null && hotel.daysLeft <= 7 ? (
        <div role="status" data-testid="subscription-banner" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {t("subscription.endsSoon", { count: Math.max(0, hotel.daysLeft) })}
        </div>
      ) : null}
      searchTo="/hotel/bookings"
      searchPlaceholder={t("bookings.searchPlaceholder")}
    />
  );
}
