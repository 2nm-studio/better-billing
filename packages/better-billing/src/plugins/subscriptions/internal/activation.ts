/** Trois chemins règlent une période : un paiement, une facture soldée, un appel. */
import type { Context } from '../../../core/index.js'
import { SubscriptionPaymentUnmatched } from '../contract/events.js'
import type { Money } from '../contract/schemas.js'
import { periods } from '../repository/tables.js'
import { refusal } from './errors.js'
import { requireSubscription, settlePeriod, subjectOf } from './periods.js'
import { periodView } from './views.js'

const TARGET = 'subscription-period'

export const activatePeriod = async (
  ctx: Context,
  { periodId, reference }: { readonly periodId: string; readonly reference?: string | undefined },
) => {
  const at = ctx.now().toISOString()
  return await ctx.transaction(async (tx) => {
    const period = await tx.find(periods, { id: periodId })
    if (!period) {
      throw refusal('PERIOD_NOT_FOUND', periodId)
    }
    return periodView(await settlePeriod(tx, period, { at, reference: reference ?? null }))
  })
}

interface Received {
  /** Une facture peut ajouter des taxes : son total couvre alors la période. */
  readonly atLeast: boolean
  readonly money: Money
  readonly periodId: string
  readonly reference: string
}

const receive = async (ctx: Context, { atLeast, money, periodId, reference }: Received) => {
  const at = ctx.now().toISOString()
  await ctx.transaction(async (tx) => {
    const period = await tx.find(periods, { id: periodId })
    if (!period || period.paymentReference === reference) {
      return
    }
    const covers = atLeast
      ? money.amountMinor >= period.amountMinor
      : money.amountMinor === period.amountMinor
    if (period.status === 'due' && money.currency === period.currency && covers) {
      await settlePeriod(tx, period, { at, reference })
      return
    }
    const { id, subscriber } = await requireSubscription(tx, period.subscriptionId)
    await tx.publish(
      SubscriptionPaymentUnmatched,
      {
        expected: { amountMinor: period.amountMinor, currency: period.currency },
        paymentReference: reference,
        periodId,
        received: money,
        subscriber,
        subscriptionId: id,
      },
      subjectOf(id),
    )
  })
}

interface Ref {
  readonly id: string
  readonly type: string
}

export const paymentReceived = async (
  ctx: Context,
  data: { amountMinor: number; currency: string; paymentId: string; target: Ref },
): Promise<void> => {
  const { amountMinor, currency, paymentId, target } = data
  if (target.type === TARGET) {
    const money = { amountMinor, currency }
    await receive(ctx, { atLeast: false, money, periodId: target.id, reference: paymentId })
  }
}

export const invoiceSettled = async (
  ctx: Context,
  data: {
    context?: Ref | undefined
    currency: string
    invoiceId: string
    totalMinor: number
  },
): Promise<void> => {
  const { context, currency, invoiceId, totalMinor } = data
  if (context?.type === TARGET) {
    const money = { amountMinor: totalMinor, currency }
    await receive(ctx, { atLeast: true, money, periodId: context.id, reference: invoiceId })
  }
}
