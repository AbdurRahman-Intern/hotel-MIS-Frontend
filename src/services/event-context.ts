import { bookingService } from './bookings.service'
import { hotelService } from './hotels.service'
import { inventoryService } from './inventory.service'
import { employeeService } from './resources.service'
import { DEFAULT_SERVICE_PERCENT, DEFAULT_VENDOR_PERCENT, type EventProfitContext } from '@/lib/event-profit'

/** DEMO MODE ONLY: everything eventProfit() needs, loaded once (menus, stock, staff, the hotel's two percentages). */
export async function loadEventContext(): Promise<EventProfitContext> {
  const [menus, items, movements, employees, hotel] = await Promise.all([
    bookingService.getMenus(), inventoryService.getItems(), inventoryService.getMovements(), employeeService.getEmployees(), hotelService.getOwnHotel(),
  ])
  return {
    menus, items, movements, employees,
    servicePercent: hotel.serviceChargePercent ?? DEFAULT_SERVICE_PERCENT,
    vendorPercent: hotel.vendorSharePercent ?? DEFAULT_VENDOR_PERCENT,
  }
}
