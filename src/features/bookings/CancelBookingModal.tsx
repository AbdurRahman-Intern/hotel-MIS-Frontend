import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { bookingService } from '@/services/bookings.service'
import { useFormat } from '@/hooks/useFormat'
import { useInvalidate } from '@/hooks/queries'
import { calcBookingTotals } from '@/lib/domain'
import { AppError } from '@/lib/axios'
import { Button, Field, Input, Modal } from '@/components/ui'
import type { Booking } from '@/types'

/**
 * CancelBookingModal  -  cancel an event and decide the CASH REFUND.
 * The owner types how much of the received money is given back (0 = the hotel keeps the deposit).
 * The money that is kept is booked as external income automatically. The hall becomes free and the stock goes back.
 */
export function CancelBookingModal({ booking, onClose, onDone }: { booking: Booking | null; onClose: () => void; onDone?: () => void }) {
  const { t } = useTranslation()
  const { money } = useFormat()
  const invalidate = useInvalidate()
  const [refund, setRefund] = useState('')
  const [reason, setReason] = useState('')
  useEffect(() => { setRefund(''); setReason('') }, [booking?.id])

  const received = booking ? calcBookingTotals(booking).received : 0
  const refundN = refund === '' ? 0 : Number(refund)
  const valid = Number.isFinite(refundN) && refundN >= 0 && refundN <= received

  const m = useMutation({
    mutationFn: () => bookingService.cancelBooking(booking!.id, { refundAmount: refundN, reason: reason || undefined }),
    onSuccess: async () => {
      await invalidate('bookings', 'booking', 'items', 'movements', 'profit-loss', 'dashboard', 'income')
      toast.success(t('bookings.cancelled')); onClose(); onDone?.()
    },
    onError: (e) => toast.error(e instanceof AppError && e.message === 'refund_too_large' ? t('bookings.refundTooLarge') : t('errors.generic')),
  })

  return (
    <Modal open={!!booking} onClose={onClose} title={t('bookings.cancel')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button variant="danger" disabled={!valid} loading={m.isPending} onClick={() => m.mutate()} data-testid="cancel-confirm">{t('bookings.cancelYes')}</Button></>}>
      {booking && (
        <div className="space-y-3">
          <p className="text-sm">{t('bookings.cancelConfirm', { name: booking.clientName })}</p>
          <div className="rounded-lg bg-slate-50 p-3 text-sm">
            <div className="flex justify-between"><span className="text-muted">{t('bookings.cashReceived')}</span><b>{money(received)}</b></div>
            <div className="flex justify-between"><span className="text-muted">{t('bookings.cashKept')}</span><b data-testid="cash-kept">{money(Math.max(0, received - (valid ? refundN : 0)))}</b></div>
          </div>
          <Field label={t('bookings.refundAmount')} hint={t('bookings.refundHint')} error={refund !== '' && !valid ? 'bookings.refundTooLarge' : undefined}>
            <Input type="number" min={0} max={received} value={refund} onChange={(e) => setRefund(e.target.value)} placeholder="0" data-testid="refund-amount" />
          </Field>
          <Field label={t('bookings.cancelReason')}><Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} /></Field>
        </div>)}
    </Modal>
  )
}
