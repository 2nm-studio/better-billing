/** Ce qu'un point de réception demande aux paiements. */
import type { Context, RawRequest } from '../../../../core/index.js'
import { attempts } from '../../repository/tables.js'
import type { Declared } from './collect.js'
import { verifyOne } from './verify.js'

export const signed = async (
  providers: readonly Declared[],
  { provider, ...delivery }: Omit<RawRequest, 'path'> & { readonly provider: string },
): Promise<boolean> => {
  const webhook = providers.find(({ id }) => id === provider)?.details.webhook
  return webhook ? await webhook.verify(delivery) : false
}

export const check = async (
  ctx: Context,
  providers: readonly Declared[],
  { provider, reference }: { provider: string; reference: string },
) => {
  const declared = providers.find(({ id }) => id === provider)
  const attempt = declared && (await ctx.db.find(attempts, { provider, reference }))
  if (!(declared && attempt)) {
    throw new Error(`no attempt with reference ${reference}`)
  }
  if (attempt.status === 'processing' || attempt.status === 'expired') {
    await verifyOne(ctx, declared, attempt)
  }
  return { checked: true }
}
