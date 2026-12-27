/** Les montants sont en plus petite unité : la monnaie dit combien de décimales. */
const formatOf = (currency: string) =>
  new Intl.NumberFormat('fr-FR', { currency, style: 'currency' })

/** Combien d'unités mineures dans une unité : 1 pour le FCFA, 100 pour l'euro. */
export const scaleOf = (currency: string): number =>
  10 ** (formatOf(currency).resolvedOptions().maximumFractionDigits ?? 0)

/** « FCFA », « € » : ce qui suit le champ du montant. */
export const symbolOf = (currency: string): string =>
  formatOf(currency)
    .formatToParts(0)
    .find(({ type }) => type === 'currency')?.value ?? currency

export const money = (amountMinor: number, currency: string): string =>
  formatOf(currency).format(amountMinor / scaleOf(currency))

export const day = (instant: string): string =>
  new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date(instant))
