/** Les tentatives en cours chez un prestataire à distance : où en sont-elles ? */
import type { Context } from '../../../../core/index.js'
import { attempts, payments } from '../../repository/tables.js'
import { categoryOf } from '../domain/payment.js'
import type { Declared } from './collect.js'
import { moveAttempt } from './move-attempt.js'

/** Assez pour une minute ; le reste attend le passage suivant. */
const BATCH = 100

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
  const open = await ctx.db.list(attempts, {
    limit: BATCH,
    where: { provider: provider.id, status: 'processing' },
  })
  // Une réponse en erreur n'empêche pas de lire les autres.
  const results = await Promise.allSettled(
    open.map(async (attempt) => await verifyOne(ctx, provider, attempt)),
  )
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) {
    throw failed.reason
  }
}

export const verify = async (ctx: Context, providers: readonly Declared[]): Promise<void> => {
  await Promise.all(
    providers
      .filter(({ details }) => details.status)
      .map(async (provider) => await verifyProvider(ctx, provider)),
  )
}
