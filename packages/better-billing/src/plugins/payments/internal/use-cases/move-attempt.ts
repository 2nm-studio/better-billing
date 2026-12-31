/** Faire avancer une tentative, et le paiement avec elle. */
import type { Context, Instance, TransactionWriter } from '../../../../core/index.js'
import type { AttemptStatus, MoveAttemptInput, ProviderDetails } from '../../contract/index.js'
import { attempts, payments, transitions } from '../../repository/tables.js'
import {
  assertMove,
  categoryOf,
  effectOnPayment,
  OPEN,
  paymentStatusAfter,
  refusal,
} from '../domain/payment.js'
import type { PaymentRow } from './publish.js'
import { publishAttempt } from './publish.js'

const assertFree = async (
  tx: TransactionWriter,
  provider: string,
  attemptId: string,
  reference: string,
): Promise<void> => {
  const taken = await tx.find(attempts, {
    id: { ne: attemptId },
    provider,
    reference,
    status: { ne: 'failed' },
  })
  if (taken) {
    throw refusal('REFERENCE_USED', reference)
  }
}

/** Un second règlement du même dû : un paiement à part, qu'on peut rembourser. */
const secondPayment = async (
  tx: TransactionWriter,
  { id: _first, ...payment }: PaymentRow,
  at: string,
): Promise<PaymentRow> =>
  await tx.create(payments, {
    ...payment,
    createdAt: at,
    decidedAt: at,
    status: 'succeeded',
  })

/** Répercute la tentative sur le paiement, et dit lequel est concerné. */
const settle = async (
  tx: TransactionWriter,
  payment: PaymentRow,
  from: AttemptStatus,
  to: AttemptStatus,
  at: string,
): Promise<PaymentRow> => {
  const effect = effectOnPayment(payment.status, from, to)
  if (effect === 'second') {
    return await secondPayment(tx, payment, at)
  }
  if (effect === 'keep') {
    return payment
  }
  const status = paymentStatusAfter(to)
  await tx.updateMany(payments, {
    set: { decidedAt: status === 'succeeded' ? at : null, status },
    where: { id: payment.id },
  })
  return { ...payment, status }
}

export const moveAttempt = async (
  ctx: Context,
  { attemptId, note, providerStatus, reference }: MoveAttemptInput,
  instance: Instance<ProviderDetails>,
) => {
  const status = categoryOf(instance.details, providerStatus)
  const at = ctx.now().toISOString()

  return await ctx.transaction(async (tx) => {
    // Un prestataire ne touche que ses propres tentatives.
    const attempt = await tx.find(attempts, { id: attemptId, provider: instance.id })
    const payment = attempt && (await tx.find(payments, { id: attempt.paymentId }))
    if (!(attempt && payment)) {
      throw refusal('ATTEMPT_UNKNOWN', attemptId)
    }
    // Après l'expiration, seule une décision du prestataire compte.
    if (attempt.status === 'expired' && OPEN.some((open) => open === status)) {
      const { id, providerStatus: known } = attempt
      return { attemptId: id, paymentId: payment.id, providerStatus: known, status: attempt.status }
    }
    assertMove(attempt.status, status)
    if (reference) {
      await assertFree(tx, instance.id, attemptId, reference)
    }
    const moved = {
      ...attempt,
      decidedAt: OPEN.includes(status) ? null : at,
      note: note ?? attempt.note,
      providerStatus,
      reference: reference ?? attempt.reference,
      status,
    }
    await tx.updateMany(attempts, {
      set: {
        decidedAt: moved.decidedAt,
        note: moved.note,
        providerStatus,
        reference: moved.reference,
        status,
      },
      where: { id: attemptId },
    })
    await tx.create(transitions, {
      at,
      attemptId,
      fromStatus: attempt.providerStatus,
      note: note ?? null,
      position: (await tx.count(transitions, { attemptId })) + 1,
      status,
      toStatus: providerStatus,
    })
    let { paymentId } = attempt
    if (status !== attempt.status) {
      const concerned = await settle(tx, payment, attempt.status, status, at)
      if (concerned.id !== paymentId) {
        paymentId = concerned.id
        await tx.updateMany(attempts, { set: { paymentId }, where: { id: attemptId } })
      }
      await publishAttempt(tx, concerned, { ...moved, paymentId })
    }
    return { attemptId, paymentId, providerStatus, status }
  })
}
