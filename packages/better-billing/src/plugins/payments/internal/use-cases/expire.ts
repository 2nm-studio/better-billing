/** Les tentatives que personne n'a confirmées à temps : le dû redevient payable. */
import type { Context } from '../../../../core/index.js'
import { attempts, payments, transitions } from '../../repository/tables.js'
import { OPEN, overdueBefore } from '../domain/payment.js'
import type { Declared } from './collect.js'
import { publishAttempt } from './publish.js'

/** Assez pour une minute ; le reste attend le passage suivant. */
const BATCH = 100

const expireOne = async (ctx: Context, id: string): Promise<void> => {
  const at = ctx.now().toISOString()
  await ctx.transaction(async (tx) => {
    // Relue dans la transaction : une réponse a pu arriver entre-temps.
    const attempt = await tx.find(attempts, { id, status: { in: OPEN } })
    const payment = attempt && (await tx.find(payments, { id: attempt.paymentId }))
    if (!(attempt && payment)) {
      return
    }
    await tx.updateMany(attempts, { set: { decidedAt: at, status: 'expired' }, where: { id } })
    await tx.create(transitions, {
      at,
      attemptId: id,
      fromStatus: attempt.providerStatus,
      note: null,
      position: (await tx.count(transitions, { attemptId: id })) + 1,
      status: 'expired',
      toStatus: attempt.providerStatus,
    })
    const reopened = payment.status === 'processing'
    if (reopened) {
      await tx.updateMany(payments, {
        set: { status: 'initiated' },
        where: { id: payment.id },
      })
    }
    await publishAttempt(tx, reopened ? { ...payment, status: 'initiated' } : payment, {
      ...attempt,
      decidedAt: at,
      status: 'expired',
    })
  })
}

export const expire = async (ctx: Context, providers: readonly Declared[]): Promise<void> => {
  for (const { details, id: provider } of providers) {
    // biome-ignore lint/performance/noAwaitInLoops: une transaction après l'autre
    const overdue = await ctx.db.list(attempts, {
      limit: BATCH,
      where: {
        createdAt: { lt: overdueBefore(details, ctx.now()) },
        provider,
        status: { in: OPEN },
      },
    })
    for (const attempt of overdue) {
      // biome-ignore lint/performance/noAwaitInLoops: une transaction après l'autre
      await expireOne(ctx, attempt.id)
    }
  }
}
