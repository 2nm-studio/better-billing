/** Ouvrir une tentative : rejoindre le paiement ouvert de la cible, ou en créer un. */
import type { Context, Instance, TransactionWriter } from '../../../../core/index.js'
import type { OpenAttemptInput, PaymentStatus, ProviderDetails } from '../../contract/index.js'
import { attempts, payments, transitions } from '../../repository/tables.js'
import {
  assertCurrency,
  assertStart,
  categoryOf,
  OPEN,
  paymentStatusAfter,
  refusal,
  sameDeal,
} from '../domain/payment.js'
import type { PaymentRow } from './publish.js'
import { publishAttempt, publishFailure } from './publish.js'

const MAX_OPEN = 100

/** Parmi les paiements ouverts de la cible, lesquels attendent une réponse, et un qui est libre. */
const openPaymentsOf = async (
  tx: TransactionWriter,
  { id, type }: OpenAttemptInput['target'],
): Promise<{ readonly busy: boolean; readonly idle: PaymentRow | undefined }> => {
  const open = await tx.list(payments, {
    limit: MAX_OPEN,
    where: { status: { in: OPEN }, targetId: id, targetType: type },
  })
  const running = await Promise.all(
    open.map(
      async ({ id: paymentId }) => await tx.find(attempts, { paymentId, status: { in: OPEN } }),
    ),
  )
  return { busy: running.some(Boolean), idle: open.find((_payment, index) => !running[index]) }
}

/** Le paiement ouvert de la cible, s'il dit la même chose ; l'ancien est remplacé sinon. */
const paymentFor = async (
  tx: TransactionWriter,
  asked: OpenAttemptInput,
  status: PaymentStatus,
  at: string,
): Promise<PaymentRow> => {
  const { busy, idle: open } = await openPaymentsOf(tx, asked.target)
  if (busy && !asked.alongside) {
    throw refusal('ATTEMPT_IN_PROGRESS', `${asked.target.type}/${asked.target.id}`)
  }
  if (open && sameDeal(open, asked)) {
    await tx.updateMany(payments, {
      set: { decidedAt: status === 'succeeded' ? at : null, status },
      where: { id: open.id },
    })
    return { ...open, status }
  }
  if (open) {
    await tx.updateMany(payments, {
      set: { decidedAt: at, status: 'failed' },
      where: { id: open.id },
    })
    await publishFailure(tx, { ...open, status: 'failed' })
  }
  return await tx.create(payments, {
    amountMinor: asked.amountMinor,
    createdAt: at,
    currency: asked.currency,
    decidedAt: status === 'succeeded' ? at : null,
    payerId: asked.payer.id,
    payerType: asked.payer.type,
    status,
    targetId: asked.target.id,
    targetType: asked.target.type,
  })
}

export const openAttempt = async (
  ctx: Context,
  asked: OpenAttemptInput,
  instance: Instance<ProviderDetails>,
) => {
  assertCurrency(instance.details, asked.currency)
  const status = categoryOf(instance.details, asked.providerStatus)
  assertStart(status)
  const at = ctx.now().toISOString()
  const { method, note, providerStatus, reference } = asked

  return await ctx.transaction(async (tx) => {
    if (
      reference &&
      (await tx.find(attempts, { provider: instance.id, reference, status: { ne: 'failed' } }))
    ) {
      throw refusal('REFERENCE_USED', reference)
    }
    const payment = await paymentFor(tx, asked, paymentStatusAfter(status), at)
    const attempt = await tx.create(attempts, {
      createdAt: at,
      decidedAt: status === 'succeeded' ? at : null,
      method: method ?? null,
      note: note ?? null,
      paymentId: payment.id,
      position: (await tx.count(attempts, { paymentId: payment.id })) + 1,
      provider: instance.id,
      providerStatus,
      reference: reference ?? null,
      status,
    })
    await tx.create(transitions, {
      at,
      attemptId: attempt.id,
      note: note ?? null,
      position: 1,
      status,
      toStatus: providerStatus,
    })
    await publishAttempt(tx, payment, attempt)
    return { attemptId: attempt.id, paymentId: payment.id, providerStatus, status }
  })
}
