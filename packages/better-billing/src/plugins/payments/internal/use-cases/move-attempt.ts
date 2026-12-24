/** Faire avancer une tentative, et le paiement avec elle. */
import type { Context, Instance, TransactionWriter } from '../../../../core/index.js'
import type { MoveAttemptInput, ProviderDetails } from '../../contract/index.js'
import { attempts, payments, transitions } from '../../repository/tables.js'
import { assertMove, categoryOf, OPEN, paymentStatusAfter, refusal } from '../domain/payment.js'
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
    if (status !== attempt.status) {
      const after = paymentStatusAfter(status)
      await tx.updateMany(payments, {
        set: { decidedAt: after === 'succeeded' ? at : null, status: after },
        where: { id: payment.id },
      })
      await publishAttempt(tx, { ...payment, status: after }, moved)
    }
    return { attemptId, paymentId: payment.id, providerStatus, status }
  })
}
