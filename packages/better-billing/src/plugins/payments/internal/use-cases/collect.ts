/** Les boutons du portail : lus dans la fiche de chaque prestataire. */
import type { Context } from '../../../../core/index.js'
import { BillingError } from '../../../../core/index.js'
import type { AskedOptions, ProviderDetails, startAttempt } from '../../contract/index.js'
import { providerDetails } from '../../contract/index.js'
import { assertCurrency } from '../domain/payment.js'
import { openAttempt } from './open-attempt.js'

export interface Declared {
  readonly details: ProviderDetails
  readonly id: string
}

/** La fiche a déjà été vérifiée au démarrage : elle est seulement relue. */
export const declared = (
  providers: readonly { readonly details?: unknown; readonly id: string }[],
): readonly Declared[] =>
  providers.map(({ details, id }) => ({ details: providerDetails.parse(details), id }))

const accepts = (details: ProviderDetails, currency: string): boolean => {
  try {
    assertCurrency(details, currency)
    return true
  } catch (error) {
    if (error instanceof BillingError) {
      return false
    }
    throw error
  }
}

export const listOptions = (providers: readonly Declared[], asked: AskedOptions) =>
  providers
    .filter(({ details }) => accepts(details, asked.currency))
    .flatMap(({ details, id }) =>
      (details.checkout?.options(asked) ?? []).map((option) => ({
        ...option,
        fields: [...option.fields],
        provider: id,
      })),
    )

export const start = async (
  providers: readonly Declared[],
  ctx: Context,
  { fields, method, provider, ...money }: ReturnType<(typeof startAttempt.input)['parse']>,
) => {
  const found = providers.find(({ id }) => id === provider)
  const offered = listOptions(providers, money).some(
    (option) => option.provider === provider && option.method === method,
  )
  if (!(found?.details.checkout && offered)) {
    throw new BillingError('OPTION_UNKNOWN', `OPTION_UNKNOWN: ${provider}/${method}`)
  }
  const { redirectUrl, ...begun } = await found.details.checkout.start({
    ...money,
    fields,
    method,
  })
  const attempt = await openAttempt(ctx, { ...money, ...begun, method }, found)
  return { ...attempt, redirectUrl }
}
