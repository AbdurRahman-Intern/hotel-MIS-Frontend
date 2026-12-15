
import { api } from '@/lib/axios'

export type HawalaType = 'meat' | 'vegetables' | 'godam' | 'labaniyat' | 'extra_expenses'
export type FreshType = Exclude<HawalaType, 'godam'>

export interface RecipeLine {
  id?: number
  type?: FreshType
  name: string
  unit: string
  perPerson: number
  unitPrice?: number | null // Saved standard unit price
  formulaType: 'per_guest' | 'per_wedding' | 'guest_range'
  fixedQuantity?: number | null
  guestRanges?: { minGuests: number; maxGuests: number | null; perPerson: number }[]
}

export interface HawalaLine {
  key: string
  name: string
  unit: string
  quantity: number
  unitPrice: number | null
  available: number | null
  cost?: number
  standardQuantity?: number
  originalName?: string
}

export interface ConfirmedHawala {
  id: string
  booking_id: string
  type: HawalaType
  description?: string | null
  status?: string
  kind?: 'standard' | 'extra'
  lines: HawalaLine[]
  total_cost: number
  confirmed_at: string
}

export interface HawalaPreview {
  type: HawalaType
  guestCount: number
  lines: HawalaLine[]
  confirmed: ConfirmedHawala | null
  draft?: { additions: HawalaInputLine[]; removedKeys: string[]; description?: string | null }
  warehouseOptions: { id: string; name: string; unit: string; available: number; unitPrice: number }[]
}

export interface HawalaInputLine {
  inventoryItemId?: string
  name?: string
  unit?: string
  quantity: number
  unitPrice?: number
}

export interface BookingHawalaReport {
  booking: {id:string;reference:string;clientName:string;eventDate:string;guestCount:number;actualGuestCount:number|null;revenue:number;salonTax:number;clientTotal?:number;photographyVendorShare?:number;decorationVendorShare?:number;received:number;remaining:number}
  extraIncomes:{id:string;date:string;description:string;amount:number}[]
  extraIncomeTotal:number
  eventExtrasTotal?:number
  hawalas: ConfirmedHawala[]
  standardHawalaTotal:number
  extraHawalaTotal:number
  totalCost:number
  profit:number
  costItems:{item:string;unit:string;quantity:number;cost:number}[]
  warehouseIssued:boolean
  note:string
}

export const hawalaService = {
  async getRecipes(menuId: string): Promise<RecipeLine[]> {
    const { data } = await api.get(
      `/menus/${menuId}/fresh-recipes`
    )
    return data
  },

  async saveRecipes(
    menuId: string,
    type: FreshType,
    lines: RecipeLine[]
  ) {
    const { data } = await api.put(
      `/menus/${menuId}/fresh-recipes`,
      {
        type,
        lines: lines.map(({ name, unit, perPerson, unitPrice, formulaType, fixedQuantity, guestRanges }) => ({
          name,
          unit,
          perPerson,
          unitPrice: unitPrice ?? null,
          formulaType, fixedQuantity: fixedQuantity ?? null, guestRanges: guestRanges ?? [],
        })),
      }
    )
    return data
  },

  async preview(
    bookingId: string,
    type: HawalaType
  ): Promise<HawalaPreview> {
    const { data } = await api.get(
      `/bookings/${bookingId}/hawalas/${type}/preview`
    )
    return data
  },

  async confirm(
    bookingId: string,
    type: HawalaType,
    prices: { key: string; unitPrice: number }[] = [],
    quantities: { key: string; quantity: number }[] = [],
    replacements: { key: string; inventoryItemId?: string; name?: string; unit?: string }[] = [],
    additions: HawalaInputLine[] = [],
    description: string = ''
  ): Promise<ConfirmedHawala> {
    const { data } = await api.post(
      `/bookings/${bookingId}/hawalas/confirm`,
      { type, prices, quantities, replacements, additions, description }
    )
    return data
  },

  async saveDraft(bookingId:string, type:HawalaType, additions:HawalaInputLine[], removedKeys:string[], description:string = '') {
    const { data } = await api.put(`/bookings/${bookingId}/hawalas/${type}/draft`, {additions,removedKeys,description})
    return data as {additions:HawalaInputLine[];removedKeys:string[];description:string}
  },
  async addExtra(bookingId:string, type:HawalaType, requestKey:string, lines:HawalaInputLine[], description:string = ''): Promise<ConfirmedHawala> {
    const { data } = await api.post(`/bookings/${bookingId}/hawalas/extra`, {type,requestKey,lines,description})
    return data
  },
  async report(bookingId:string):Promise<BookingHawalaReport> {
    const {data} = await api.get(`/bookings/${bookingId}/hawalas/report`)
    return data
  },

  async history(
    bookingId: string
  ): Promise<ConfirmedHawala[]> {
    const { data } = await api.get(
      `/bookings/${bookingId}/hawalas`
    )
    return data
  },
}
