/** Les tentatives en cours chez un prestataire à distance : où en sont-elles ? */
import type { Context } from '../../../../core/index.js'
import { attempts, payments } from '../../repository/tables.js'
import { categoryOf, overdueBefore } from '../domain/payment.js'
import type { Declared } from './collect.js'
import { expire } from './expire.js'
import { moveAttempt } from './move-attempt.js'

/** Assez pour une minute ; le reste attend le passage suivant. */
const BATCH = 100
/** Après l'expiration, le prestataire est encore interrogé une journée. */
const LATE_MINUTES = 24 * 60

export const verifyOne = async (
  ctx: Context,
  provider: Declared,
  { id, paymentId, reference }: { id: string; paymentId: string; reference: string | null },
): Promise<void> => {
  const { details } = provider
  const found = reference ? await details.status?.({ reference }) : undefined
  if (!found || categoryOf(details, found.providerStatus) === 'processing') {
    return
  }
  const payment = await ctx.db.find(payments, { id: paymentId })
  // Un montant ou une devise différents ne valent pas un succès.
  const differs =
    categoryOf(details, found.providerStatus) === 'succeeded' &&
    ((found.amountMinor ?? payment?.amountMinor) !== payment?.amountMinor ||
      (found.currency ?? payment?.currency) !== payment?.currency)
  if (differs) {
    console.error('better-billing: provider amount differs', { attemptId: id, found })
    return
  }
  await moveAttempt(ctx, { attemptId: id, providerStatus: found.providerStatus }, provider)
}

const verifyProvider = async (ctx: Context, provider: Declared): Promise<void> => {
  const processing = await ctx.db.list(attempts, {
    limit: BATCH,
    where: { provider: provider.id, status: 'processing' },
  })
  const late = await ctx.db.list(attempts, {
    limit: BATCH,
    where: {
      createdAt: { gt: overdueBefore(provider.details, ctx.now(), LATE_MINUTES) },
      provider: provider.id,
      status: 'expired',
    },
  })
  const open = [...processing, ...late]
  // Une réponse en erreur n'empêche pas de lire les autres.
  const results = await Promise.allSettled(
    open.map(async (attempt) => await verifyOne(ctx, provider, attempt)),
  )
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) {
    throw failed.reason
  }
}

/** Interroger d'abord, expirer ensuite : un succès déjà là l'emporte. */
export const verify = async (ctx: Context, providers: readonly Declared[]): Promise<void> => {
  const results = await Promise.allSettled(
    providers
      .filter(({ details }) => details.status)
      .map(async (provider) => await verifyProvider(ctx, provider)),
  )
  await expire(ctx, providers)
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) {
    throw failed.reason
  }
}
