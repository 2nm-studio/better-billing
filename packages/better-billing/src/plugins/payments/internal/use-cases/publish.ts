/** Les événements d'un paiement, tels que le contrat les promet. */
import type { Row, TransactionWriter } from '../../../../core/index.js'
import type { AttemptStatus } from '../../contract/index.js'
import {
  PaymentAttemptExpired,
  PaymentAttemptFailed,
  PaymentFailed,
  PaymentInitiated,
  PaymentProcessing,
  PaymentSucceeded,
} from '../../contract/index.js'
import type { attempts, payments } from '../../repository/tables.js'

export type PaymentRow = Row<(typeof payments)['fields']>
export type AttemptRow = Row<(typeof attempts)['fields']>

const EVENTS = {
  expired: PaymentAttemptExpired,
  failed: PaymentAttemptFailed,
  initiated: PaymentInitiated,
  processing: PaymentProcessing,
  succeeded: PaymentSucceeded,
} as const satisfies Record<AttemptStatus, unknown>

const dataOf = (payment: PaymentRow) => ({
  amountMinor: payment.amountMinor,
  currency: payment.currency,
  payer: { id: payment.payerId, type: payment.payerType },
  paymentId: payment.id,
  target: { id: payment.targetId, type: payment.targetType },
})

const subjectOf = ({ id }: PaymentRow) => ({ subject: `payment/${id}` })

export const publishAttempt = async (
  tx: TransactionWriter,
  payment: PaymentRow,
  attempt: AttemptRow,
): Promise<void> => {
  await tx.publish(
    EVENTS[attempt.status],
    {
      ...dataOf(payment),
      attemptId: attempt.id,
      provider: attempt.provider,
      providerStatus: attempt.providerStatus,
      reference: attempt.reference ?? undefined,
    },
    subjectOf(payment),
  )
}

export const publishFailure = async (tx: TransactionWriter, payment: PaymentRow): Promise<void> => {
  await tx.publish(PaymentFailed, dataOf(payment), subjectOf(payment))
}
