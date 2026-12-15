
/**
 * HAWALA MANAGEMENT PAGE
 * ----------------------
 * This screen manages three types of wedding requisitions:
 * 1) Meat: quantity comes from the menu formula; user supplies unit prices.
 * 2) Vegetables: same as meat; nothing is deducted from warehouse stock.
 * 3) Godam: quantity comes from menu ingredients; prices and available stock
 *    come from Laravel inventory. Confirming Godam deducts dry goods.
 *
 * IMPORTANT: The React page displays previews; the Laravel API recalculates
 * the authoritative quantities, validates prices and stock, and saves confirmation.
 * Do not subtract warehouse stock directly in this component.
 */
import { useEffect, useState } from 'react'
import {
  useNavigate,
  useParams,
} from 'react-router-dom'
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { BookingExtraIncomePanel } from './BookingExtraIncomePanel'
import { toast } from 'sonner'
import {
  Drumstick,
  Leaf,
  Warehouse,
  Printer,
  Send,
  Pencil,
  Plus,
  Trash2,
  FileText,
  Milk, ReceiptText,
} from 'lucide-react'

import {
  useBookings,
  useMenus,
  useInvalidate,
} from '@/hooks/queries'

import {
  hawalaService,
  type HawalaType,
  type FreshType,
  type RecipeLine,
  type HawalaLine,
  type HawalaInputLine,
} from '@/services/hawala.service'

import { useFormat } from '@/hooks/useFormat'
import { HawalaPrintSheet, type HawalaPrintLine } from './HawalaPrintSheet'
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  PageHeader,
  QueryBoundary,
  SectionCard,
  Select,
  TableShell,
  StatusBadge,
} from '@/components/ui'

/** Convert an API or JavaScript error into a message for the toast/UI. */
function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'Request failed. Please try again.'
}

/** Available Hawala tabs. The `type` strings must match the Laravel API. */
const TYPES: {
  type: HawalaType
  title: string
  icon: typeof Drumstick
}[] = [
  { type: 'meat', title: 'Meat Hawala', icon: Drumstick },
  { type: 'vegetables', title: 'Vegetable Hawala', icon: Leaf },
  { type: 'godam', title: 'Godam Hawala', icon: Warehouse },
  { type: 'labaniyat', title: 'Labaniyat / Dairy', icon: Milk },
  { type: 'extra_expenses', title: 'Extra Expenses', icon: ReceiptText },
]

/** Default row when a user adds an item to a meat/vegetable formula. */
const emptyRecipe = (): RecipeLine => ({
  name: '',
  unit: 'kg',
  perPerson: 0,
  unitPrice: null,
  formulaType: 'per_guest', fixedQuantity: null, guestRanges: [],
})

/** Main page. A booking ID may be provided via /hotel/bookings/:id/hawala. */
export function HawalaPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { money, num, date } = useFormat()

  // Existing React Query hooks fetch booking and menu lists via your app services.
  const bookings = useBookings()
  const menus = useMenus()
  const invalidate = useInvalidate()
  const queryClient = useQueryClient()

  // Active Hawala category. Changing it triggers a different preview request.
  const [type, setType] = useState<HawalaType>('meat')
  const [hawalaDescription, setHawalaDescription] = useState('')
  const [extraDescription, setExtraDescription] = useState('')
  // User-entered unit prices for meat/vegetables, indexed by recipe-line key.
  // Strings preserve blank input (which means 'price not entered yet').
  const [prices, setPrices] = useState<Record<string, string>>({})
  // Controls the confirmation dialog; no deduction happens until confirmation.
  const [confirmOpen, setConfirmOpen] = useState(false)
  // Booking-only edits: quantity or substitution, for ALL three Hawala types.
  const [editingHawala, setEditingHawala] = useState(false)
  const [editedQuantities, setEditedQuantities] = useState<Record<string, string>>({})
  // Godam substitution = inventory id; fresh substitution = name and unit.
  const [replacements, setReplacements] = useState<Record<string, string>>({})
  const [freshReplacementUnits, setFreshReplacementUnits] = useState<Record<string, string>>({})
  const [additions, setAdditions] = useState<(HawalaInputLine & {localId:number})[]>([])
  // Rows being entered are separate from lines already added to the main Hawala.
  const [pendingAdditions, setPendingAdditions] = useState<(HawalaInputLine & {localId:number})[]>([])
  const [nextAdditionId, setNextAdditionId] = useState(1)
  const [removedKeys, setRemovedKeys] = useState<string[]>([])
  const [extraLines, setExtraLines] = useState<(HawalaInputLine & {localId:number})[]>([])
  const [nextExtraId, setNextExtraId] = useState(1)
  const [extraRequestKey, setExtraRequestKey] = useState(() => crypto.randomUUID())

  // Local editor for per-guest meat/vegetable standards.
  const [editingFormula, setEditingFormula] = useState(false)
  const [formulaLines, setFormulaLines] = useState<RecipeLine[]>([])

  // Only non-draft, non-cancelled bookings can be selected for Hawala.
  const usable = (bookings.data ?? [])
    .filter(
      (b) => b.status !== 'cancelled' &&
             b.status !== 'draft'
    )
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate))

  const booking = usable.find((b) => b.id === id)

  const menu = menus.data?.find(
    (m) => m.id === booking?.menuId
  )

  // Empty IDs disable API queries until a valid booking/menu is selected.
  const bookingId = booking?.id ?? ''
  const menuId = menu?.id ?? ''
  const freshType = type !== 'godam'

  // PREVIEW: GET /bookings/{bookingId}/hawalas/{type}/preview
  // Laravel calculates required quantity = per_person * guest_count.
  // This endpoint MUST NOT change inventory.
  const preview = useQuery({
    queryKey: ['hawala-preview', bookingId, type],
    queryFn: () => hawalaService.preview(bookingId, type),
    enabled: Boolean(bookingId),
    retry: false,
  })

  // HISTORY: GET /bookings/{bookingId}/hawalas
  // Used to display saved types, costs, and dates for this booking.
  const history = useQuery({
    queryKey: ['hawala-history', bookingId],
    queryFn: () => hawalaService.history(bookingId),
    enabled: Boolean(bookingId),
  })

  // FORMULAS: GET /menus/{menuId}/fresh-recipes
  // Returns the editable standards shared by bookings using the same menu.
  const recipes = useQuery({
    queryKey: ['hawala-recipes', menuId],
    queryFn: () => hawalaService.getRecipes(menuId),
    enabled: Boolean(menuId),
  })

  // Avoid carrying user-entered prices or a draft formula into a different
  // booking or Hawala type.
  useEffect(() => {
    setPrices({})
    setEditingFormula(false)
    setConfirmOpen(false)
    setEditingHawala(false)
    setEditedQuantities({})
    setReplacements({})
    setFreshReplacementUnits({})
    setAdditions([])
    setRemovedKeys([])
    setPendingAdditions([])
    setExtraLines([])
    setHawalaDescription('')
    setExtraDescription('')
    setExtraRequestKey(crypto.randomUUID())
  }, [bookingId, type])

  // Preview quantities come from the backend, not from local calculations.
  const lines = preview.data?.lines ?? []
  const confirmed = preview.data?.confirmed ?? null

  // Restore saved, wedding-specific draft changes from Laravel after navigation or refresh.
  useEffect(() => {
    if (!preview.data || preview.data.confirmed) return
    const saved = preview.data.draft
    setAdditions((saved?.additions ?? []).map((r, i) => ({...r,localId:i+1})))
    setNextAdditionId((saved?.additions?.length ?? 0)+1)
    setRemovedKeys(saved?.removedKeys ?? [])
    setHawalaDescription(saved?.description ?? '')
  }, [bookingId, type, preview.dataUpdatedAt])
  const visibleLines = lines.filter((line) => !removedKeys.includes(line.key))

  const warehouseOptions = preview.data?.warehouseOptions ?? []
  const quantityFor = (line: HawalaLine): number =>
    editedQuantities[line.key] !== undefined
      ? Number(editedQuantities[line.key])
      : line.quantity

  const warehouseFor = (line: HawalaLine) => {
    const chosen = replacements[line.key]
    return warehouseOptions.find((item) => item.id === (chosen || line.key))
  }
  const shownName = (line: HawalaLine) =>
    !confirmed && replacements[line.key]
      ? type === 'godam'
        ? warehouseFor(line)?.name ?? line.name
        : replacements[line.key]
      : line.name
  const shownUnit = (line: HawalaLine) =>
    !confirmed && replacements[line.key]
      ? type === 'godam'
        ? warehouseFor(line)?.unit ?? line.unit
        : freshReplacementUnits[line.key] || line.unit
      : line.unit
  const showQuantity = (line: HawalaLine) =>
    confirmed ? line.quantity : quantityFor(line)

  const adjustmentsValid = visibleLines.every((line) => {
    const quantity = quantityFor(line)
    if (!Number.isFinite(quantity) || quantity <= 0 ||
        Math.abs(quantity * 100 - Math.round(quantity * 100)) > 0.000001) return false
    if (!replacements[line.key]) return true
    if (type === 'godam') return !!warehouseFor(line)
    return replacements[line.key].trim().length > 0 &&
      (freshReplacementUnits[line.key] ?? line.unit).trim().length > 0
  }) && (type !== 'godam'
    ? new Set(visibleLines.map((line) => shownName(line).trim().toLowerCase())).size === visibleLines.length
    : new Set(visibleLines.map((line) => warehouseFor(line)?.id ?? line.key)).size === visibleLines.length)

  const currentRecipes = (recipes.data ?? []).filter(
    (r) => r.type === type
  )

  /** Copy saved formula rows into local editable state (do not modify cache). */
  function startFormulaEdit() {
    setFormulaLines(
      currentRecipes.map((r) => ({
        name: r.name,
        unit: type === 'extra_expenses' ? 'pcs' : r.unit,
        perPerson: r.perPerson,
        unitPrice: r.unitPrice ?? null,
        formulaType: r.formulaType ?? 'per_guest',
        fixedQuantity: r.fixedQuantity ?? null,
        guestRanges: r.guestRanges ?? [],
      }))
    )
    setEditingFormula(true)
  }

  // FORMULA SAVE: PUT /menus/{menuId}/fresh-recipes
  // The server saves the quantities per guest. Refresh both recipe and preview.
  const saveFormula = useMutation({
    mutationFn: () =>
      hawalaService.saveRecipes(
        menuId,
        type as FreshType,
        type === 'extra_expenses' ? formulaLines.map(line => ({...line, unit:'pcs'})) : formulaLines
      ),

    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['hawala-recipes', menuId],
      })
      await queryClient.invalidateQueries({
        queryKey: ['hawala-preview', bookingId],
      })
      setEditingFormula(false)
      toast.success('Formula saved successfully')
    },

    onError: (error) => toast.error(errorMessage(error)),
  })

  /** Edit a single local formula row without mutating previous state. */
  function updateFormula(
    index: number,
    patch: Partial<RecipeLine>
  ) {
    setFormulaLines((previous) =>
      previous.map((line, i) =>
        i === index ? { ...line, ...patch } : line
      )
    )
  }

  /** Reject invalid or repeated ingredient names before calling the API. */
  function submitFormula() {
    const valid = formulaLines.every(
      (line) =>
        line.name.trim().length > 0 &&
        line.unit.trim().length > 0 &&
        (line.formulaType === 'per_guest'
          ? Number.isFinite(line.perPerson) && line.perPerson > 0
          : line.formulaType === 'per_wedding'
            ? Number(line.fixedQuantity) > 0
            : (line.guestRanges ?? []).length > 0)
    )

    if (!valid) {
      toast.error('Enter valid ingredient names and quantities')
      return
    }

    const names = formulaLines.map(
      (line) => line.name.trim().toLowerCase()
    )

    if (new Set(names).size !== names.length) {
      toast.error('Duplicate ingredient names are not allowed')
      return
    }

    saveFormula.mutate()
  }

  /**
   * Determine the per-unit price used for the on-screen cost estimate.
   * Godam: displayed cost comes from Laravel warehouse data (read-only).
   * Meat/vegetables: the user must enter a price for every line.
   * The server checks and applies the authoritative price when confirming.
   */
  function getPrice(line: HawalaLine): number | null {
    if (type === 'godam') {
      return Number(warehouseFor(line)?.unitPrice ?? line.unitPrice ?? 0)
    }

    const value = prices[line.key]

    // A replacement may have a completely different cost from the recipe.
    // Require an explicit wedding-only price when the item changes.
    if (value === undefined || value.trim() === '') {
      if (replacements[line.key]) return null
      return line.unitPrice === null || line.unitPrice === undefined
        ? null
        : Number(line.unitPrice)
    }

    const parsed = Number(value)

    return Number.isFinite(parsed) && parsed >= 0
      ? parsed
      : null
  }

  /** Cost = quantity * unit price. Historical confirmed costs stay immutable. */
  function lineTotal(line: HawalaLine): number {
    if (confirmed) {
      return Number(line.cost ?? 0)
    }

    const price = getPrice(line)
    return price === null ? 0 : showQuantity(line) * price
  }

  // For Godam, do not let the user confirm while the preview shows a shortage.
  // Laravel also checks stock in a transaction, since it can change after preview.
  const hasShortage =
    type === 'godam' &&
    visibleLines.some(
      (line) =>
        Number(warehouseFor(line)?.available ?? line.available ?? 0) < showQuantity(line)
    )

  // Meat/vegetable confirmation requires a valid price for every recipe line.
  const allPricesEntered =
    type === 'godam' ||
    visibleLines.every((line) => getPrice(line) !== null)

  const resolveExtra = (line: HawalaInputLine): HawalaInputLine & {available?: number} => {
    if (type !== 'godam') return {...line,available:undefined}
    const item = warehouseOptions.find((v) => v.id === line.inventoryItemId)
    return { ...line, name: item?.name, unit: item?.unit, unitPrice: item?.unitPrice, available: item?.available }
  }
  const validNewRows = (rows: HawalaInputLine[]) => rows.every((raw) => {
    const r = resolveExtra(raw)
    if (!Number.isFinite(r.quantity) || r.quantity <= 0 || Math.abs(r.quantity * 100 - Math.round(r.quantity * 100)) > 1e-6) return false
    if (type === 'godam') return !!r.inventoryItemId && r.quantity <= (r.available ?? 0)
    return !!r.name?.trim() && (type === 'extra_expenses' || !!r.unit?.trim()) && r.unitPrice !== undefined && Number.isFinite(r.unitPrice) && r.unitPrice >= 0
  }) && (type !== 'godam'
    ? new Set(rows.map((r) => r.name?.trim().toLowerCase())).size === rows.length
    : new Set(rows.map((r) => r.inventoryItemId)).size === rows.length)
  const additionCost = additions.reduce((sum, line) => {
    const r = resolveExtra(line)
    return sum + r.quantity * (r.unitPrice ?? 0)
  }, 0)
  const extraCost = extraLines.reduce((sum, line) => {
    const r = resolveExtra(line)
    return sum + r.quantity * (r.unitPrice ?? 0)
  }, 0)
  const addedKeys = new Set(additions.map((r) => type === 'godam' ? r.inventoryItemId : r.name?.trim().toLowerCase()))
  const noDuplicateAdditions = additions.every((r) =>
    !visibleLines.some((line) => type === 'godam' ? (replacements[line.key] || line.key) === r.inventoryItemId : shownName(line).trim().toLowerCase() === r.name?.trim().toLowerCase()))
    && addedKeys.size === additions.length
  const addRow = (extra: boolean) => {
    if (extra) {
      setExtraLines((prev) => [...prev, {localId:nextExtraId,quantity:1,unit:'kg',name:'',unitPrice:0,inventoryItemId:''}])
      setNextExtraId((n) => n + 1)
    } else {
      setPendingAdditions((prev) => [...prev, {localId:nextAdditionId,quantity:1,unit:type === 'extra_expenses' ? 'pcs' : 'kg',name:'',unitPrice:0,inventoryItemId:''}])
      setNextAdditionId((n) => n + 1)
    }
  }
  const updateRow = (extra:boolean, rowId:number, patch:Partial<HawalaInputLine>) => {
    const change=(prev:(HawalaInputLine & {localId:number})[]) => prev.map((r) => r.localId===rowId ? {...r,...patch}:r)
    if(extra) setExtraLines(change); else setPendingAdditions(change)
  }
  const removeRow = (extra:boolean, rowId:number) => {
    if(extra) setExtraLines((prev)=>prev.filter((r)=>r.localId!==rowId))
    else setPendingAdditions((prev)=>prev.filter((r)=>r.localId!==rowId))
  }

  const newIngredientEditor = (rows:(HawalaInputLine & {localId:number})[], extra:boolean) => (
    <div className="space-y-3">
      {rows.map((row) => {
        const actual = resolveExtra(row)
        return <div key={row.localId} className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-5">
          {type === 'godam' ? (
            <Field label="Warehouse item"><Select value={row.inventoryItemId ?? ''} onChange={(e) => updateRow(extra,row.localId,{inventoryItemId:e.target.value})}>
              <option value="">Select item</option>
              {warehouseOptions.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.available} {item.unit})</option>)}
            </Select></Field>
          ) : (
            <Field label="Ingredient"><Input value={row.name ?? ''} onChange={(e) => updateRow(extra,row.localId,{name:e.target.value})}/></Field>
          )}
          {type === 'extra_expenses' ? null : type === 'godam' ? <div className="text-sm self-end">{actual.unit ?? '—'}</div> : (
            <Field label="Unit"><Input value={row.unit ?? ''} onChange={(e) => updateRow(extra,row.localId,{unit:e.target.value})}/></Field>
          )}
          <Field label="Quantity"><Input type="number" min="0.01" step="0.01" value={row.quantity} onChange={(e) => updateRow(extra,row.localId,{quantity:Number(e.target.value)})}/></Field>
          {type === 'godam' ? <div className="self-end">{money(actual.unitPrice ?? 0)}</div> : (
            <Field label={type === 'extra_expenses' ? 'قیمت (AFN)' : 'Unit price'}><Input type="number" min="0" step="0.01" value={row.unitPrice ?? 0} onChange={(e) => updateRow(extra,row.localId,{unitPrice:Number(e.target.value)})}/></Field>
          )}
          <div className="flex items-end gap-2"><strong className="text-sm">{money(row.quantity*(actual.unitPrice??0))}</strong>
            <Button variant="ghost" onClick={() => removeRow(extra,row.localId)}><Trash2 className="size-4"/></Button>
          </div>
        </div>
      })}
      <Button variant="secondary" onClick={() => addRow(extra)}><Plus className="size-4"/> Add Ingredient</Button>
    </div>
  )

  // Validate ALL main additions together, including already-staged ingredients.
  const canAddToMain = pendingAdditions.length > 0 &&
    validNewRows(pendingAdditions) &&
    validNewRows([...additions, ...pendingAdditions]) &&
    [...additions, ...pendingAdditions].every((r) =>
      !visibleLines.some((line) => type === 'godam'
        ? (replacements[line.key] || line.key) === r.inventoryItemId
        : shownName(line).trim().toLowerCase() === r.name?.trim().toLowerCase()))

  const saveDraftM = useMutation({
    mutationFn: (state:{items:HawalaInputLine[];removed:string[];description?:string}) =>
      hawalaService.saveDraft(bookingId,type,state.items,state.removed,state.description ?? hawalaDescription),
    onSuccess: async () => {
      await queryClient.invalidateQueries({queryKey:['hawala-preview',bookingId,type]})
      toast.success('Saved to this wedding Hawala draft. No stock deducted yet.')
    },
    onError: (err) => toast.error(errorMessage(err)),
  })
  const addPendingToMain = () => {
    if (!canAddToMain || saveDraftM.isPending) {
      toast.error('Check ingredient name, quantity, price, stock and duplicates.')
      return
    }
    const updated = [...additions, ...pendingAdditions]
    saveDraftM.mutate({items:updated.map(({localId,...line})=>line),removed:removedKeys}, {
      onSuccess: () => {setPendingAdditions([])}
    })
  }
  const removeMainAddition = (rowId:number) => {
    if (saveDraftM.isPending) return
    const updated = additions.filter((r)=>r.localId!==rowId)
    saveDraftM.mutate({items:updated.map(({localId,...line})=>line),removed:removedKeys})
  }
  const removeStandard = (key:string) => {
    if (saveDraftM.isPending) return
    const updated = [...removedKeys,key]
    saveDraftM.mutate({items:additions.map(({localId,...line})=>line),removed:updated})
  }
  const restoreStandard = (key:string) => {
    if (saveDraftM.isPending) return
    saveDraftM.mutate({items:additions.map(({localId,...line})=>line),removed:removedKeys.filter(k=>k!==key)})
  }

  // For a confirmed Hawala, show the saved historical total, not a new estimate.
  const totalCost = confirmed
    ? Number(confirmed.total_cost)
    : visibleLines.reduce(
        (total, line) => total + lineTotal(line),
        0
      ) + additionCost

  // UI safeguard only. Laravel must enforce these rules independently.
  const canConfirm =
    !saveDraftM.isPending &&
    Boolean(booking) &&
    !confirmed &&
    !preview.isLoading &&
    !preview.isError &&
    (visibleLines.length > 0 || additions.length > 0) &&
    validNewRows(additions) && noDuplicateAdditions &&
    !hasShortage &&
    allPricesEntered &&
    adjustmentsValid &&
    pendingAdditions.length === 0 &&
    !editingHawala

  // CONFIRM: POST /bookings/{bookingId}/hawalas/confirm
  // Meat/vegetables: send user prices; Laravel stores cost without stock deduction.
  // Godam: send no prices; Laravel reads inventory unit cost, deducts stock,
  // and saves stock movements + Hawala atomically. Duplicate confirmations
  // for the same booking/type must be rejected server-side.
  const confirmHawala = useMutation({
    mutationFn: () => {
      if (!bookingId) {
        throw new Error('Select a booking first')
      }

      const priceList =
        type === 'godam'
          ? []
          : visibleLines.map((line) => ({
              key: line.key,
              unitPrice: getPrice(line)!,
            }))

      return hawalaService.confirm(
        bookingId,
        type,
        priceList,
        visibleLines.filter((line) => editedQuantities[line.key] !== undefined && showQuantity(line) !== line.quantity)
          .map((line) => ({ key: line.key, quantity: showQuantity(line) })),
        visibleLines.filter((line) => !!replacements[line.key]).map((line) =>
          type === 'godam'
            ? { key: line.key, inventoryItemId: replacements[line.key] }
            : { key: line.key, name: replacements[line.key].trim(), unit: (freshReplacementUnits[line.key] ?? line.unit).trim() }
        ),
        additions.map(({localId, ...row}) => row),
        hawalaDescription
      )
    },

    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['hawala-preview', bookingId],
        }),
        queryClient.invalidateQueries({
          queryKey: ['hawala-history', bookingId],
        }),
        invalidate('items', 'movements', 'bookings'),
      ])

      setAdditions([])
      setPendingAdditions([])
      toast.success('Hawala confirmed successfully')
      setConfirmOpen(false)
    },

    onError: (error) => {
      setConfirmOpen(false)
      toast.error(errorMessage(error))
      void preview.refetch()
    },
  })

  const extraMutation = useMutation({
    mutationFn: () => hawalaService.addExtra(bookingId,type,extraRequestKey,extraLines.map(({localId,...line}) => line),extraDescription),
    onSuccess: async () => {
      setExtraLines([])
      setExtraDescription('')
      setExtraRequestKey(crypto.randomUUID())
      await Promise.all([
        queryClient.invalidateQueries({queryKey:['hawala-history',bookingId]}),
        queryClient.invalidateQueries({queryKey:['hawala-preview',bookingId]}),
        queryClient.invalidateQueries({queryKey:['hawala-report',bookingId]}),
        invalidate('items','movements','bookings','profit-loss'),
      ])
      toast.success('Extra Hawala saved and included in booking costs')
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const confirmedHistory = history.data ?? []

  const typeLabel = TYPES.find(
    (entry) => entry.type === type
  )?.title ?? 'Hawala'

  // After confirmation use snapshotted prices/quantities stored on the Hawala.
  const displayLines: HawalaLine[] =
    confirmed?.lines ?? visibleLines

  // Print only the wedding's final requisition lines. Recipe formulas and
  // per-guest standards are deliberately excluded from the print document.
  const printLines: HawalaPrintLine[] = displayLines.map((line) => {
    const unitPrice = confirmed
      ? Number(line.unitPrice ?? 0)
      : getPrice(line)

    return {
      name: confirmed ? line.name : shownName(line),
      unit: confirmed ? line.unit : shownUnit(line),
      quantity: confirmed ? Number(line.quantity) : showQuantity(line),
      unitPrice,
      cost: confirmed
        ? Number(line.cost ?? 0)
        : unitPrice === null ? null : lineTotal(line),
      originalName: line.originalName,
    }
  })
  if (!confirmed) additions.forEach((added) => {
    const line = resolveExtra(added)
    printLines.push({name:line.name || '-',unit:line.unit || '-',quantity:line.quantity,unitPrice:line.unitPrice ?? null,cost:line.quantity*(line.unitPrice ?? 0)})
  })
  const hasCompletePrintCosts = printLines.every((line) => line.cost !== null)

  return (
    <>
      {booking && !preview.isLoading && !preview.isError && (
        <HawalaPrintSheet
          type={type}
          reference={booking.reference}
          client={booking.clientName}
          hall={booking.hallName ?? ''}
          eventDate={date(booking.eventDate)}
          shift={booking.shift}
          guests={booking.guestCount}
          menuName={menu?.name ?? ''}
          description={confirmed ? (confirmed.description ?? '') : hawalaDescription}
          confirmed={Boolean(confirmed)}
          confirmedAt={confirmed?.confirmed_at}
          lines={printLines}
          totalCost={hasCompletePrintCosts ? totalCost : null}
        />
      )}
      <PageHeader
        title={t('hawala.title')}
        subtitle="Meat, vegetables, warehouse, dairy and extra expenses Hawala management"
        breadcrumbs={[
          {
            label: t('nav.bookings'),
            to: '/hotel/bookings',
          },
          {
            label: t('nav.hawala'),
          },
        ]}
      />

      <QueryBoundary queries={[bookings, menus]}>
        {/* BOOKING SELECTION */}
        <Card className="mb-5 p-4">
          <Field label={t('hawala.pickBooking')}>
            <Select
              value={id ?? ''}
              onChange={(e) =>
                navigate(
                  e.target.value
                    ? `/hotel/bookings/${e.target.value}/hawala`
                    : '/hotel/bookings/hawala'
                )
              }
            >
              <option value="">
                {t('common.select')}
              </option>

              {usable.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.reference} · {b.clientName} · {date(b.eventDate)}
                </option>
              ))}
            </Select>
          </Field>
        </Card>

        {!booking ? (
          <Card>
            <EmptyState
              icon={FileText}
              title={t('hawala.pickTitle')}
              description={t('hawala.pickText')}
            />
          </Card>
        ) : (
          <div className="space-y-5">
            {/* BOOKING SUMMARY */}
            <Card className="grid gap-4 p-4 text-sm sm:grid-cols-5 lg:grid-cols-6">
              {([
                ['bookings.reference', booking.reference],
                ['bookings.client', booking.clientName],
                ['bookings.eventDate', date(booking.eventDate)],
                ['bookings.guests', num(booking.guestCount)],
                ['bookings.menu', menu?.name ?? '-'],
              ] as [string, string][]).map(([label, value]) => (
                <div key={label}>
                  <p className="text-xs text-muted">
                    {t(label)}
                  </p>
                  <p className="mt-1 font-semibold">
                    {value}
                  </p>
                </div>
              ))}

              <div>
                <p className="text-xs text-muted">
                  {t('common.status')}
                </p>
                <StatusBadge status={booking.status} />
              </div>
            </Card>

            {/* HAWALA TABS */}
            <div className="grid gap-3 sm:grid-cols-5">
              {TYPES.map((entry) => {
                const Icon = entry.icon
                const active = entry.type === type

                return (
                  <button
                    key={entry.type}
                    type="button"
                    onClick={() => setType(entry.type)}
                    className={`flex items-center justify-center gap-2 rounded-xl border p-4 text-sm font-semibold transition-colors ${
                      active
                        ? 'border-brand-500 bg-brand-50 text-brand-700'
                        : 'border-line bg-white text-muted hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="size-5" />
                    {entry.title}
                  </button>
                )
              })}
            </div>

            {/* FORMULA CONFIGURATION: users enter per-guest meat/vegetable
                standards here. Godam recipes are managed in Menu Management. */}
            {freshType && !confirmed && (
              <SectionCard
                title={`${typeLabel} Formula`}
                subtitle="Standard quantity: per guest, per wedding, or guest ranges"
                action={
                  !editingFormula ? (
                    <Button
                      variant="secondary"
                      onClick={startFormulaEdit}
                      disabled={!menuId || recipes.isLoading}
                    >
                      <Pencil className="size-4" />
                      Edit Formula
                    </Button>
                  ) : undefined
                }
              >
                {recipes.isError && (
                  <p className="text-sm text-red-600">
                    {errorMessage(recipes.error)}
                  </p>
                )}

                {editingFormula ? (
                  <div className="space-y-3">
                    {formulaLines.map((line, index) => (
                      <div
                        key={index}
                        className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-[1fr_100px_130px_150px_auto]"
                      >
                        <Field label="Item name">
                          <Input
                            value={line.name}
                            onChange={(e) =>
                              updateFormula(index, {
                                name: e.target.value,
                              })
                            }
                          />
                        </Field>

                        {type !== 'extra_expenses' && <Field label="Unit">
                          <Select
                            value={line.unit}
                            onChange={(e) =>
                              updateFormula(index, {
                                unit: e.target.value,
                              })
                            }
                          >
                            <option value="kg">kg</option>
                            <option value="g">g</option>
                            <option value="L">L</option>
                            <option value="pcs">pcs</option>
                          </Select>
                        </Field>}

                        <div className="space-y-2">
                          <Field label="Formula type">
                            <Select value={line.formulaType ?? 'per_guest'} onChange={(e) => updateFormula(index,{formulaType:e.target.value as RecipeLine['formulaType']})}>
                              <option value="per_guest">Per Guest</option>
                              <option value="per_wedding">Per Wedding</option>
                              <option value="guest_range">Guest Range</option>
                            </Select>
                          </Field>
                          {line.formulaType === 'per_wedding' ? (
                            <Field label="Fixed quantity"><Input type="number" min="0.0001" step="0.0001" value={line.fixedQuantity ?? ''} onChange={(e)=>updateFormula(index,{fixedQuantity:e.target.value === '' ? null : Number(e.target.value)})}/></Field>
                          ) : line.formulaType === 'guest_range' ? (
                            <div className="space-y-2">
                              {(line.guestRanges ?? []).map((r, ri) => <div key={ri} className="space-y-1 rounded border p-2 text-xs">
                                <label>From guests <Input type="number" min="1" value={r.minGuests} onChange={(e) => {const a=[...(line.guestRanges??[])];a[ri]={...r,minGuests:Number(e.target.value)};updateFormula(index,{guestRanges:a})}}/></label>
                                <label>To guests (blank = unlimited)<Input type="number" min="1" value={r.maxGuests ?? ''} onChange={(e) => {const a=[...(line.guestRanges??[])];a[ri]={...r,maxGuests:e.target.value ? Number(e.target.value):null};updateFormula(index,{guestRanges:a})}}/></label>
                                <label>Per guest quantity<Input type="number" min="0.0001" step="0.0001" value={r.perPerson} onChange={(e) => {const a=[...(line.guestRanges??[])];a[ri]={...r,perPerson:Number(e.target.value)};updateFormula(index,{guestRanges:a})}}/></label>
                                <Button variant="ghost" onClick={()=>updateFormula(index,{guestRanges:(line.guestRanges??[]).filter((_,j)=>j!==ri)})}><Trash2 className="size-3"/></Button>
                              </div>)}
                              <Button variant="secondary" onClick={()=>updateFormula(index,{guestRanges:[...(line.guestRanges??[]),{minGuests:1,maxGuests:null,perPerson:0.18}]})}>Add range</Button>
                              <p className="text-xs text-muted">Start at 1, contiguous ranges, final maximum blank.</p>
                            </div>
                          ) : (
                            <Field label="Per guest"><Input type="number" min="0.0001" step="0.0001" value={line.perPerson} onChange={(e)=>updateFormula(index,{perPerson:Number(e.target.value)})}/></Field>
                          )}
                        </div>

                        <Field label="Default unit price (AFN)">
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="Not set"
                            value={line.unitPrice ?? ''}
                            onChange={(e) =>
                              updateFormula(index, {
                                unitPrice: e.target.value === '' ? null : Number(e.target.value),
                              })
                            }
                          />
                        </Field>

                        <button
                          type="button"
                          className="self-end rounded-lg p-2 text-red-600 hover:bg-red-50"
                          onClick={() =>
                            setFormulaLines((previous) =>
                              previous.filter(
                                (_, i) => i !== index
                              )
                            )
                          }
                        >
                          <Trash2 className="size-5" />
                        </button>
                      </div>
                    ))}

                    <Button
                      variant="secondary"
                      onClick={() =>
                        setFormulaLines((previous) => [
                          ...previous,
                          {...emptyRecipe(), unit: type === 'extra_expenses' ? 'pcs' : 'kg'},
                        ])
                      }
                    >
                      <Plus className="size-4" />
                      Add Item
                    </Button>

                    <div className="flex gap-2">
                      <Button
                        onClick={submitFormula}
                        loading={saveFormula.isPending}
                      >
                        Save Formula
                      </Button>

                      <Button
                        variant="secondary"
                        onClick={() =>
                          setEditingFormula(false)
                        }
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {currentRecipes.length === 0 ? (
                      <p className="text-sm text-muted">
                        No formula configured for this menu.
                      </p>
                    ) : (
                      <TableShell>
                        <thead>
                          <tr>
                            <th className="th">Item</th>
                            {type !== 'extra_expenses' && <th className="th">Unit</th>}
                            <th className="th">Formula</th>
                            <th className="th">Default unit price</th>
                          </tr>
                        </thead>
                        <tbody>
                          {currentRecipes.map((r, i) => (
                            <tr
                              key={r.id ?? i}
                              className="border-t border-line"
                            >
                              <td className="td">{r.name}</td>
                              {type !== 'extra_expenses' && <td className="td">{r.unit}</td>}
                              <td className="td">
                                {r.formulaType === 'per_wedding' ? `Fixed: ${r.fixedQuantity ?? 0}` : r.formulaType === 'guest_range' ? `${r.guestRanges?.length ?? 0} guest ranges` : `Per guest: ${num(r.perPerson,4)}`}
                              </td>
                              <td className="td">
                                {r.unitPrice == null ? '—' : money(r.unitPrice)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </TableShell>
                    )}
                  </div>
                )}
              </SectionCard>
            )}

            <Card className="p-4 space-y-3">
              <Field label="شرح حواله / Hawala Description">
                <textarea className="input w-full min-h-24" rows={3} maxLength={2000}
                  placeholder="توضیحات مربوط به این حواله را وارد کنید..."
                  value={confirmed ? (confirmed.description ?? '') : hawalaDescription}
                  disabled={Boolean(confirmed)}
                  onChange={(e) => setHawalaDescription(e.target.value)} />
              </Field>
              {!confirmed && (
                <Button variant="secondary" disabled={!bookingId || saveDraftM.isPending}
                  loading={saveDraftM.isPending}
                  onClick={() => saveDraftM.mutate({items:additions.map(({localId,...line})=>line),removed:removedKeys,description:hawalaDescription})}>
                  Save Description / ذخیره شرح حواله
                </Button>
              )}
            </Card>

            {/* HAWALA PREVIEW: read-only quantities calculated by Laravel;
                editable prices only for unconfirmed meat/vegetable lines. */}
            <SectionCard
              title={typeLabel}
              subtitle={`Calculated for ${num(
                preview.data?.guestCount ??
                booking.guestCount
              )} guests`}
              action={
                <div className="no-print flex gap-2">
                  <Button
                    variant="secondary"
                    disabled={!booking || preview.isLoading || preview.isError || printLines.length === 0}
                    onClick={() => window.print()}
                  >
                    <Printer className="size-4" />
                    Print
                  </Button>

                  {!confirmed && (
                    <Button
                      variant="secondary"
                      disabled={editingHawala && (!adjustmentsValid || hasShortage)}
                      onClick={() => {
                        if (editingHawala) setEditingHawala(false)
                        else {
                          setEditedQuantities(Object.fromEntries(lines.map((line) => [line.key, String(line.quantity)])))
                          setEditingHawala(true)
                        }
                      }}
                    >
                      <Pencil className="size-4" />
                      {editingHawala ? 'Ready / آماده' : 'Edit items / ویرایش اجناس'}
                    </Button>
                  )}

                  {/* Add directly to this booking's main Hawala, not to Extra Hawala. */}
                  {!confirmed && (
                    <Button
                      variant="secondary"
                      disabled={!booking || preview.isLoading || preview.isError}
                      onClick={() => {
                        addRow(false)
                        window.requestAnimationFrame(() => {
                          document.getElementById('standard-hawala-additions')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                        })
                      }}
                    >
                      <Plus className="size-4" />
                      New Ingredient / جنس جدید
                    </Button>
                  )}

                  {!confirmed && (
                    <Button
                      disabled={!canConfirm}
                      onClick={() => setConfirmOpen(true)}
                    >
                      <Send className="size-4" />
                      Confirm Hawala
                    </Button>
                  )}
                </div>
              }
            >
              {preview.isLoading ? (
                <p className="p-4 text-sm text-muted">
                  Calculating Hawala...
                </p>
              ) : preview.isError ? (
                <div className="space-y-3">
                  <p className="text-sm text-red-600">
                    {errorMessage(preview.error)}
                  </p>
                  <Button
                    variant="secondary"
                    onClick={() => void preview.refetch()}
                  >
                    Retry
                  </Button>
                </div>
              ) : confirmed ? (
                <div className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
                  Confirmed — this Hawala cannot be issued again.
                </div>
              ) : null}

              {displayLines.length === 0 && additions.length === 0 ? (
                !preview.isLoading &&
                !preview.isError && (
                  <EmptyState
                    title={t('hawala.noRecipe')}
                  />
                )
              ) : (
                <>
                  {(displayLines.length > 0 || additions.length > 0) && (
                  <TableShell>
                    <thead>
                      <tr>
                        <th className="th">#</th>
                        <th className="th">Item</th>
                        <th className="th">Required</th>
                        {type !== 'extra_expenses' && <th className="th">Unit</th>}
                        {type === 'godam' && (
                          <th className="th">Available</th>
                        )}
                        <th className="th">Unit price</th>
                        <th className="th">Total cost</th>
                        <th className="th">Status</th>
                        {!confirmed && <th className="th">Remove</th>}
                      </tr>
                    </thead>

                    <tbody>
                      {displayLines.map((line, index) => {
                        const shortage =
                          type === 'godam' &&
                          !confirmed &&
                          Number(warehouseFor(line)?.available ?? line.available ?? 0) <
                            showQuantity(line)

                        return (
                          <tr
                            key={line.key}
                            className="border-t border-line"
                          >
                            <td className="td">{index + 1}</td>
                            <td className="td font-medium">
                              {shownName(line)}
                              {editingHawala && !confirmed && (
                                <div className="mt-2 space-y-1">
                                  {type === 'godam' ? (
                                    <Select
                                      value={replacements[line.key] ?? ''}
                                      onChange={(e) => {
                                          setReplacements((prev) => ({ ...prev, [line.key]: e.target.value }))
                                          // A substitute needs its own price; never carry over the old price.
                                          if (type !== 'godam') {
                                            setPrices((prev) => {
                                              const next = { ...prev }
                                              delete next[line.key]
                                              return next
                                            })
                                          }
                                        }}
                                    >
                                      <option value="">Keep original / اصلی</option>
                                      {warehouseOptions.filter((option) => option.id !== line.key).map((option) => (
                                        <option key={option.id} value={option.id}>
                                          {option.name} ({option.available} {option.unit})
                                        </option>
                                      ))}
                                    </Select>
                                  ) : (
                                    <>
                                      <Input
                                        placeholder="Replacement ingredient / جنس جایگزین"
                                        value={replacements[line.key] ?? ''}
                                        onChange={(e) => {
                                          setReplacements((prev) => ({ ...prev, [line.key]: e.target.value }))
                                          // A substitute needs its own price; never carry over the old price.
                                          
                                            setPrices((prev) => {
                                              const next = { ...prev }
                                              delete next[line.key]
                                              return next
                                            })
                                          
                                        }}
                                      />
                                      {replacements[line.key] && type !== 'extra_expenses' && (
                                        <Input
                                          placeholder="Replacement unit, e.g. kg"
                                          value={freshReplacementUnits[line.key] ?? line.unit}
                                          onChange={(e) => setFreshReplacementUnits((prev) => ({ ...prev, [line.key]: e.target.value }))}
                                        />
                                      )}
                                    </>
                                  )}
                                  <p className="text-xs text-muted">Standard: {line.name}</p>
                                </div>
                              )}
                            </td>
                            <td className="td">
                              {editingHawala && !confirmed ? (
                                <Input type="number" min="0.01" step="0.01" className="w-28"
                                  value={editedQuantities[line.key] ?? String(line.quantity)}
                                  onChange={(e) => setEditedQuantities((prev) => ({ ...prev, [line.key]: e.target.value }))} />
                              ) : num(showQuantity(line), 2)}
                              {editingHawala && !confirmed && (
                                <p className="text-xs text-muted">Standard: {num(line.quantity, 2)}</p>
                              )}
                            </td>
                            {type !== 'extra_expenses' && <td className="td">{shownUnit(line)}</td>}

                            {type === 'godam' && (
                              <td className="td">
                                {confirmed
                                  ? '—'
                                  : num(
                                      Number(warehouseFor(line)?.available ?? line.available ?? 0),
                                      2
                                    )}
                              </td>
                            )}

                            <td className="td">
                              {type === 'godam' || confirmed ? (
                                money(
                                  Number(confirmed ? line.unitPrice ?? 0 : getPrice(line) ?? 0)
                                )
                              ) : (
                                <Input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  className="w-32"
                                  value={prices[line.key] ?? (replacements[line.key] ? '' : line.unitPrice ?? '')}
                                  placeholder={replacements[line.key] ? 'Replacement price' : 'Default / override'}
                                  onChange={(e) =>
                                    setPrices((previous) => ({
                                      ...previous,
                                      [line.key]: e.target.value,
                                    }))
                                  }
                                />
                              )}
                            </td>

                            <td className="td font-semibold">
                              {money(
                                confirmed
                                  ? Number(line.cost ?? 0)
                                  : lineTotal(line)
                              )}
                            </td>

                            <td className="td">
                              {confirmed ? (
                                <span className="font-medium text-emerald-600">
                                  Issued
                                </span>
                              ) : shortage ? (
                                <span className="font-medium text-red-600">
                                  Shortage
                                </span>
                              ) : (
                                <span className="font-medium text-emerald-600">
                                  Ready
                                </span>
                              )}
                            </td>
                            {!confirmed && (
                              <td className="td">
                                <button type="button" title="Remove from this wedding only" disabled={saveDraftM.isPending}
                                  className="rounded-lg p-2 text-red-600 hover:bg-red-50" onClick={() => removeStandard(line.key)}>
                                  <Trash2 className="size-4"/>
                                </button>
                              </td>
                            )}
                          </tr>
                        )
                      })}
                      {!confirmed && additions.map((added, i) => {
                        const item = resolveExtra(added)
                        return (
                          <tr key={`added-${added.localId}`} className="border-t border-blue-100 bg-blue-50/40">
                            <td className="td">{displayLines.length + i + 1}</td>
                            <td className="td font-medium">{item.name} <span className="text-xs text-muted">(Added)</span></td>
                            <td className="td">{num(added.quantity,2)}</td>
                            {type !== 'extra_expenses' && <td className="td">{item.unit}</td>}
                            {type === 'godam' && <td className="td">{num(item.available ?? 0,2)}</td>}
                            <td className="td">{money(item.unitPrice ?? 0)}</td>
                            <td className="td font-semibold">{money(added.quantity*(item.unitPrice??0))}</td>
                            <td className="td text-blue-700">Draft</td>
                            <td className="td"><button type="button" title="Remove added ingredient" disabled={saveDraftM.isPending}
                              onClick={() => removeMainAddition(added.localId)} className="rounded-lg p-2 text-red-600 hover:bg-red-50">
                              <Trash2 className="size-4"/></button></td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </TableShell>
                  )}

                  <div className="mt-4 flex items-center justify-between rounded-lg bg-slate-50 p-4">
                    <span className="font-semibold">
                      Total Hawala Cost
                    </span>
                    <span className="text-xl font-bold">
                      {money(totalCost)}
                    </span>
                  </div>
                </>
              )}

              {!confirmed && removedKeys.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium">Removed only for this wedding:</span>
                  {removedKeys.map(key => <Button key={key} variant="secondary" disabled={saveDraftM.isPending}
                    onClick={() => restoreStandard(key)}>Restore {lines.find(l=>l.key===key)?.name ?? key}</Button>)}
                </div>
              )}
              {!confirmed && (
                <div id="standard-hawala-additions" className="mt-4 rounded-lg border border-line p-4 space-y-3">
                  <h3 className="font-semibold">Add Ingredient to Main Hawala / افزودن جنس به حواله اصلی</h3>
                  <p className="text-xs text-muted">
                    Add items here for this wedding only, including Extra Expenses. The shared menu formula is never changed.
                    Saved here as a booking-specific draft; Confirm Hawala will finalize the issue and deduct Godam stock.
                  </p>
                  {pendingAdditions.length > 0 && newIngredientEditor(pendingAdditions, false)}
                  {pendingAdditions.length === 0 && (
                    <Button variant="secondary" onClick={() => addRow(false)}>
                      <Plus className="size-4"/> Add Ingredient
                    </Button>
                  )}
                  {pendingAdditions.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-muted">{pendingAdditions.length} new item(s) being entered</span>
                      <Button disabled={!canAddToMain || saveDraftM.isPending} loading={saveDraftM.isPending} onClick={addPendingToMain}>
                        <Plus className="size-4"/> Add to Main Hawala / افزودن به حواله
                      </Button>
                    </div>
                  )}
                  {pendingAdditions.length > 0 && !canAddToMain && (
                    <p className="text-sm text-red-600">Complete each item and check duplicate names, valid amounts, prices, and stock.</p>
                  )}
                  {additions.length > 0 && (
                    <div className="rounded-lg border border-line p-3 space-y-2">
                      <h4 className="text-sm font-semibold">Added to Main Hawala — awaiting final confirmation</h4>
                      {additions.map((row) => {
                        const resolved = resolveExtra(row)
                        return (
                          <div key={row.localId} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 text-sm">
                            <span>{resolved.name} — {num(row.quantity, 2)} {type === 'extra_expenses' ? '' : resolved.unit} × {money(resolved.unitPrice ?? 0)}</span>
                            <div className="flex items-center gap-2">
                              <strong>{money(row.quantity * (resolved.unitPrice ?? 0))}</strong>
                              <Button variant="ghost" disabled={saveDraftM.isPending} onClick={() => removeMainAddition(row.localId)}>
                                <Trash2 className="size-4"/>
                              </Button>
                            </div>
                          </div>
                        )
                      })}
                      <p className="text-right font-semibold">Added items: {money(additionCost)}</p>
                    </div>
                  )}
                  {type === 'extra_expenses' && lines.length === 0 && additions.length === 0 && pendingAdditions.length === 0 && (
                    <p className="text-sm text-muted">No default expense formula is required. Add an expense above to start this wedding's main Extra Expenses Hawala.</p>
                  )}
                </div>
              )}

              {hasShortage && !confirmed && (
                <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  Insufficient warehouse stock. Add missing
                  items before confirming Godam Hawala.
                </p>
              )}

              {!allPricesEntered &&
                freshType &&
                !confirmed &&
                (visibleLines.length > 0 || additions.length > 0) && (
                  <p className="mt-3 text-sm text-amber-700">
                    Enter the unit price for every item
                    before confirming.
                  </p>
                )}
            </SectionCard>

            <SectionCard title={`Extra ${typeLabel} / حواله اضافی`} subtitle="Issue additional ingredients repeatedly during the wedding. Every confirmation is saved separately.">
              <Field label="شرح حواله اضافی / Extra Hawala Description">
                <textarea className="input w-full min-h-20" rows={2} maxLength={2000}
                  placeholder="توضیحات حواله اضافی..." value={extraDescription}
                  onChange={(e) => setExtraDescription(e.target.value)} />
              </Field>
              {newIngredientEditor(extraLines,true)}
              <div className="flex flex-wrap justify-between items-center gap-3 rounded-lg bg-slate-50 p-4">
                <strong>Extra issue total: {money(extraCost)}</strong>
                <Button disabled={!bookingId || !extraLines.length || !validNewRows(extraLines) || extraMutation.isPending || booking.status === 'cancelled'} loading={extraMutation.isPending} onClick={() => {
                  if (window.confirm(`Confirm extra ${typeLabel} for ${money(extraCost)}?${type === 'godam' ? ' Warehouse stock will be deducted.' : ''}`)) extraMutation.mutate()
                }}><Plus className="size-4"/> Confirm Extra Hawala</Button>
              </div>
              <p className="text-xs text-muted">Each confirmed extra issue is immutable, booking-linked and included in profit costs.</p>
            </SectionCard>
            <div className="no-print flex gap-2">
              <Button variant="secondary" onClick={()=>navigate(`/hotel/bookings/${bookingId}/hawala-report`)}>
                <Printer className="size-4"/> Print All Hawalas, Extra Issues & Profit
              </Button>
            </div>

            <BookingExtraIncomePanel bookingId={bookingId} disabled={booking.status === 'cancelled' || booking.status === 'draft'} />

            {/* HAWALA HISTORY: confirmed records belong to the selected booking.
                Their saved costs are used for the wedding's total Hawala cost. */}
            <SectionCard
              title="Confirmed Hawala History"
              subtitle="All confirmed Hawalas for this booking"
            >
              {history.isLoading ? (
                <p className="text-sm text-muted">
                  Loading history...
                </p>
              ) : history.isError ? (
                <p className="text-sm text-red-600">
                  {errorMessage(history.error)}
                </p>
              ) : confirmedHistory.length === 0 ? (
                <EmptyState
                  title="No confirmed Hawalas yet"
                />
              ) : (
                <TableShell>
                  <thead>
                    <tr>
                      <th className="th">Type</th>
                      <th className="th">Status</th>
                      <th className="th">Date</th>
                      <th className="th">Items</th>
                      <th className="th">Cost</th>
                    </tr>
                  </thead>

                  <tbody>
                    {confirmedHistory.map((h) => (
                      <tr
                        key={h.id}
                        className="border-t border-line"
                      >
                        <td className="td font-medium">
                          {h.type}
                          {h.description && <span className="block text-xs text-muted whitespace-pre-wrap">{h.description}</span>}
                        </td>
                        <td className="td">{h.status}</td>
                        <td className="td">
                          {date(h.confirmed_at)}
                        </td>
                        <td className="td">
                          {h.lines?.length ?? 0}
                        </td>
                        <td className="td font-semibold">
                          {money(Number(h.total_cost))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
              )}

              {confirmedHistory.length > 0 && (
                <div className="mt-4 flex justify-between rounded-lg bg-slate-50 p-4 font-bold">
                  <span>Total Wedding Hawala Cost</span>
                  <span>
                    {money(
                      confirmedHistory.reduce(
                        (total, h) =>
                          total + Number(h.total_cost),
                        0
                      )
                    )}
                  </span>
                </div>
              )}
            </SectionCard>
          </div>
        )}
      </QueryBoundary>

      {/* Final user confirmation. The API is called only from onConfirm;
          opening this dialog does not create a Hawala or deduct stock. */}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        loading={confirmHawala.isPending}
        tone="primary"
        title={`Confirm ${typeLabel}`}
        message={
          type === 'godam'
            ? `Confirm ${lines.length + additions.length} warehouse items? Inventory quantities will be deducted and ${money(totalCost)} recorded as wedding material cost.`
            : `Confirm ${lines.length + additions.length} items with total cost ${money(totalCost)}? No warehouse stock will be deducted.`
        }
        confirmLabel="Confirm Hawala"
        onConfirm={() => {
          if (canConfirm) confirmHawala.mutate()
        }}
      />
    </>
  )
}
