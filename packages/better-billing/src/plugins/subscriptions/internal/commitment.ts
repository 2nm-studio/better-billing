/** L'engagement réglé en plusieurs échéances : son découpage et son état. */
import type { Sold } from './domain/money.js'
import { priceFor } from './domain/money.js'
import { refusal } from './errors.js'
import type { SubscriptionRow, VersionRow } from './views.js'

/** Le reste de la division va sur la première échéance. */
const part = (total: number, of: number, index: number): number =>
  Math.floor(total / of) + (index === 1 ? total % of : 0)

export interface Terms {
  readonly creditMinor: number
  readonly discountMinor: number
  readonly totalMinor: number
}

/** Une échéance d'un engagement ; le crédit éteint les premières. */
export const slice = (
  { creditMinor, discountMinor, totalMinor }: Terms,
  duration: number,
  of: number,
  index: number,
) => {
  let before = 0
  for (let earlier = 1; earlier < index; earlier += 1) {
    before += part(totalMinor, of, earlier)
  }
  const due = part(totalMinor, of, index)
  const credit = Math.min(Math.max(0, creditMinor - before), due)
  return {
    amountMinor: due - credit,
    commitmentCreditMinor: of > 1 ? creditMinor : null,
    commitmentTotalMinor: of > 1 ? totalMinor : null,
    creditMinor: credit,
    discountMinor: part(discountMinor, of, index),
    duration,
    installmentCount: of > 1 ? of : null,
    installmentIndex: of > 1 ? index : null,
  }
}

/** La première échéance d'une durée entière. */
export const firstOf = (
  version: VersionRow,
  quantity: number,
  sold: Sold,
  of: number,
  creditMinor = 0,
) => {
  const { discountMinor, totalMinor } = priceFor(version, quantity, sold)
  const credit = Math.min(creditMinor, totalMinor)
  return slice({ creditMinor: credit, discountMinor, totalMinor }, sold.count, of, 1)
}

/** Le nombre d'échéances demandé, ou le seul en vente, ou une. */
export const installmentsSold = (sold: Sold, wanted?: number): number => {
  const offered = sold.installments
  const [only] = offered
  const count = wanted ?? (offered.length === 1 && only ? only : 1)
  if (!offered.includes(count)) {
    throw refusal('INSTALLMENTS_NOT_SOLD', `${count}`)
  }
  return count
}

/** Des échéances restent à payer. */
export const committed = ({
  commitmentPaid,
  commitmentTotalMinor,
  installments,
}: SubscriptionRow): boolean =>
  commitmentTotalMinor !== null && (commitmentPaid ?? 0) < (installments ?? 1)

export const NO_COMMITMENT = {
  commitmentCreditMinor: null,
  commitmentPaid: null,
  commitmentPaidMinor: null,
  commitmentTotalMinor: null,
} as const

export const commitmentView = ({
  commitmentPaid,
  commitmentPaidMinor,
  commitmentTotalMinor,
  installments,
}: SubscriptionRow) =>
  commitmentTotalMinor === null
    ? null
    : {
        of: installments ?? 1,
        paid: commitmentPaid ?? 0,
        paidMinor: commitmentPaidMinor ?? 0,
        remainingMinor: commitmentTotalMinor - (commitmentPaidMinor ?? 0),
      }
