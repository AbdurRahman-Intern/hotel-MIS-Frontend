import { tenantResource } from './tenant-resource'
import { round2, sum } from '@/lib/domain'
import type { Booking, InventoryItem, Menu, RequisitionResult, StockMovement } from '@/types'

/**
 * requisition.service.ts  -  DEMO MODE ONLY. Takes a booking's menu items out of the warehouse.
 *
 * With Laravel this is done by the server (RequisitionService::sync) every time a booking is created,
 * edited or cancelled, so nothing in this file runs there. In demo mode (GitHub Pages) there is no server,
 * so the same rules are repeated here:
 *
 *   items needed = menu recipe x guests
 *   - draft / cancelled / no menu  -> nothing is held for the booking (anything issued before is put back)
 *   - already issued exactly       -> nothing to do
 *   - otherwise                    -> put back the old issue, then take out the new amounts
 *   - not enough stock             -> nothing is taken; the shortages are returned
 *
 * Keep it identical to RequisitionService.php.
 */
const items = tenantResource<InventoryItem>('inventoryItems', 'inv')
const movements = tenantResource<StockMovement>('stockMovements', 'mv')
const menus = tenantResource<Menu>('menus', 'menu')
const today = () => new Date().toISOString().slice(0, 10)

/** Puts everything issued for the booking back into the warehouse and removes those stock-out rows. */
export async function releaseRequisition(bookingId: string): Promise<void> {
  const out = (await movements.list()).filter((m) => m.type === 'out' && m.bookingId === bookingId)
  for (const m of out) {
    const item = await items.get(m.itemId).catch(() => null)
    if (item) await items.update(item.id, { quantity: round2(item.quantity + m.quantity), updatedAt: today() })
    await movements.remove(m.id)
  }
}

/** Makes the warehouse match the booking. Safe to call many times. */
export async function syncRequisition(booking: Booking): Promise<RequisitionResult> {
  const wanted = ['pending', 'confirmed', 'completed'].includes(booking.status) && !!booking.menuId
  const menu = wanted ? (await menus.list()).find((m) => m.id === booking.menuId) : undefined
  if (!wanted || !menu || menu.ingredients.length === 0) {
    await releaseRequisition(booking.id)
    return { status: booking.status === 'draft' ? 'draft' : 'none', shortages: [] }
  }

  const needed = (all: InventoryItem[]) => menu.ingredients.map((g) => ({ item: all.find((i) => i.id === g.inventoryItemId), required: round2(g.perPerson * booking.guestCount) }))

  // Already issued exactly as needed?
  const issued = (await movements.list()).filter((m) => m.type === 'out' && m.bookingId === booking.id)
  const issuedBy = new Map<string, number>()
  issued.forEach((m) => issuedBy.set(m.itemId, round2((issuedBy.get(m.itemId) ?? 0) + m.quantity)))
  const lines = needed(await items.list())
  if (issuedBy.size === lines.length && lines.every((l) => l.item && Math.abs((issuedBy.get(l.item.id) ?? -1) - l.required) < 0.005)) return { status: 'issued', shortages: [] }

  // Put the old issue back, then check the stock again.
  await releaseRequisition(booking.id)
  const fresh = needed(await items.list())
  const shortages = fresh.filter((l) => !l.item || l.item.quantity < l.required)
    .map((l) => ({ name: l.item?.name ?? '-', unit: l.item?.unit ?? '', required: l.required, available: l.item?.quantity ?? 0 }))
  if (shortages.length) return { status: 'shortage', shortages }

  for (const l of fresh) {
    const item = l.item!
    await movements.create({ itemId: item.id, type: 'out', quantity: l.required, unitCost: item.unitCost, date: today(), reference: `${booking.eventType} - ${booking.clientName}`, bookingId: booking.id })
    await items.update(item.id, { quantity: round2(item.quantity - l.required), updatedAt: today() })
  }
  return { status: 'issued', shortages: [] }
}

/** For tests/diagnostics: the cost of what was issued. */
export async function issuedCost(bookingId: string): Promise<number> {
  return round2(sum((await movements.list()).filter((m) => m.type === 'out' && m.bookingId === bookingId).map((m) => m.quantity * m.unitCost)))
}
