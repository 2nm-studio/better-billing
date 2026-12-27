/** Ce qui reste à payer, et ce que le prochain paiement peut être. */
import type { PartialPayment } from '../contract/index.js'

/** La prochaine tranche s'arrête au premier palier pas encore atteint. */
const nextInstalment = (amounts: readonly number[], paid: number): number => {
  let step = 0
  for (const value of amounts) {
    step += value
    if (step > paid) {
      return step - paid
    }
  }
  return 0
}

export const nextAmount = (
  partial: PartialPayment | null,
  { due, paid }: { readonly due: number; readonly paid: number },
): number => {
  if (partial?.mode === 'free') {
    return Math.min(due, partial.minimumMinor ?? 1)
  }
  if (partial) {
    return Math.min(due, nextInstalment(partial.amountsMinor, paid))
  }
  return due
}

/** Libre : entre le minimum et le reste dû. Sinon : exactement ce qui est demandé. */
export const acceptsAmount = (
  partial: PartialPayment | null,
  asked: number,
  { due, next }: { readonly due: number; readonly next: number },
): boolean => (partial?.mode === 'free' ? asked >= next && asked <= due : asked === next)
