/** Lire les paiements, leurs tentatives et leur historique. */
import type { Instance, QueryContext, Row } from '../../../../core/index.js'
import type { ListPaymentsInput } from '../../contract/index.js'
import { paymentStatus } from '../../contract/index.js'
import { attempts, payments, transitions } from '../../repository/tables.js'

/** Au-delà, un paiement ne raconte plus rien à l'écran. */
const ATTEMPTS = 100
const HISTORY = 100

const summaryOf = (payment: Row<(typeof payments)['fields']>) => ({
  amountMinor: payment.amountMinor,
  createdAt: payment.createdAt,
  currency: payment.currency,
  decidedAt: payment.decidedAt,
  id: payment.id,
  payer: { id: payment.payerId, type: payment.payerType },
  status: payment.status,
  target: { id: payment.targetId, type: payment.targetType },
})

export const getPayment = async (ctx: QueryContext, paymentId: string) => {
  const payment = await ctx.db.find(payments, { id: paymentId })
  if (!payment) {
    return null
  }
  const tried = await ctx.db.list(attempts, {
    limit: ATTEMPTS,
    sortBy: { direction: 'asc', field: 'position' },
    where: { paymentId },
  })
  const withHistory = await Promise.all(
    tried.map(async (attempt) => ({
      ...attempt,
      history: [
        ...(await ctx.db.list(transitions, {
          limit: HISTORY,
          sortBy: { direction: 'asc', field: 'position' },
          where: { attemptId: attempt.id },
        })),
      ],
    })),
  )
  return { ...summaryOf(payment), attempts: withHistory }
}

/** Compté en base ; un état sans paiement n'est pas rendu. */
export const statusCounts = async (ctx: Pick<QueryContext, 'db'>) => {
  const counted = await Promise.all(
    paymentStatus.options.map(async (status) => ({
      count: await ctx.db.count(payments, { status }),
      status,
    })),
  )
  return counted.filter(({ count }) => count > 0)
}

export const listPayments = async (
  ctx: QueryContext,
  { limit, offset, payer, status, target }: ListPaymentsInput,
) => {
  const rows = await ctx.db.list(payments, {
    limit,
    offset,
    sortBy: { direction: 'desc', field: 'createdAt' },
    where: {
      ...(payer && { payerId: payer.id, payerType: payer.type }),
      ...(status && { status }),
      ...(target && { targetId: target.id, targetType: target.type }),
    },
  })
  return rows.map((row) => summaryOf(row))
}

/** La tentative d'une instance, avec ce que son paiement règle. */
export const getAttempt = async (
  ctx: QueryContext,
  attemptId: string,
  instance: Instance<unknown>,
) => {
  const attempt = await ctx.db.find(attempts, { id: attemptId, provider: instance.id })
  const payment = attempt && (await ctx.db.find(payments, { id: attempt.paymentId }))
  if (!(attempt && payment)) {
    return null
  }
  const { amountMinor, currency, payer, target } = summaryOf(payment)
  return {
    amountMinor,
    attemptId,
    currency,
    payer,
    paymentId: payment.id,
    providerStatus: attempt.providerStatus,
    status: attempt.status,
    target,
  }
}
