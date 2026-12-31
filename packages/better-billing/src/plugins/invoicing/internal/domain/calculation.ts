/**
 * Les montants d'un document, dans cet ordre : brut, réduction de ligne,
 * réduction du document répartie au prorata, taxes.
 */
import { BillingError } from '../../../../core/index.js'
import { allocateProRata, exact, percentOf, sum } from './money.js'

export interface Tax {
  readonly code: string
  readonly label: string
  readonly rateBp: number
}

export type Discount = Readonly<{ label?: string | undefined }> &
  Readonly<{ amountMinor: number } | { rateBp: number }>

export interface LineContent {
  readonly description: string
  readonly discount?: Discount | undefined
  readonly quantity: number
  readonly source?: Readonly<{ type: string; id: string }> | undefined
  /** Les taxes de cette ligne ; vide, elle est exonérée. */
  readonly taxes: readonly Tax[]
  readonly unitAmountMinor: number
}

export interface DocumentContent {
  readonly discount?: Discount | undefined
  readonly lines: readonly LineContent[]
  /** Les taxes de tout le document. */
  readonly taxes?: readonly Tax[] | undefined
}

export interface AppliedTax extends Tax {
  readonly amountMinor: number
  readonly baseMinor: number
  readonly scope: 'document' | 'line'
}

export interface Line extends Omit<LineContent, 'taxes'> {
  readonly appliedTaxes: readonly AppliedTax[]
  readonly discountMinor: number
  readonly grossMinor: number
  readonly netMinor: number
  readonly sharedDiscountMinor: number
  readonly taxes: readonly Tax[]
  readonly taxMinor: number
  readonly totalMinor: number
}

export interface Amounts {
  readonly discountMinor: number
  readonly grossMinor: number
  readonly lines: readonly Line[]
  readonly netMinor: number
  readonly taxMinor: number
  readonly totalMinor: number
}

const discountOf = (discount: Discount | undefined, base: number): number => {
  if (!discount) {
    return 0
  }
  const amount = 'rateBp' in discount ? percentOf(base, discount.rateBp) : discount.amountMinor
  if (amount > base) {
    throw new BillingError('DISCOUNT_TOO_LARGE', `${amount} is more than ${base}`)
  }
  return amount
}

/** La part de chaque ligne dans chaque taxe du document. */
const documentTaxes = (
  taxes: readonly Tax[],
  nets: readonly number[],
): readonly (readonly AppliedTax[])[] => {
  const base = sum(nets)
  const shares = taxes.map((tax) => ({
    amounts: allocateProRata(percentOf(base, tax.rateBp), nets),
    tax,
  }))
  return nets.map((net, index) =>
    shares.map(({ amounts, tax }) => ({
      ...tax,
      amountMinor: amounts[index] ?? 0,
      baseMinor: net,
      scope: 'document',
    })),
  )
}

export const calculate = ({ discount, lines, taxes = [] }: DocumentContent): Amounts => {
  const reduced = lines.map((line) => {
    const grossMinor = exact(line.quantity * line.unitAmountMinor)
    const discountMinor = discountOf(line.discount, grossMinor)
    return { discountMinor, grossMinor, line, rest: grossMinor - discountMinor }
  })
  const rests = reduced.map(({ rest }) => rest)
  const shared = allocateProRata(discountOf(discount, sum(rests)), rests)
  const nets = rests.map((rest, index) => rest - (shared[index] ?? 0))
  const fromDocument = documentTaxes(taxes, nets)

  const computed = reduced.map(({ discountMinor, grossMinor, line }, index): Line => {
    const netMinor = nets[index] ?? 0
    const appliedTaxes: readonly AppliedTax[] = [
      ...line.taxes.map(
        (tax): AppliedTax => ({
          ...tax,
          amountMinor: percentOf(netMinor, tax.rateBp),
          baseMinor: netMinor,
          scope: 'line',
        }),
      ),
      ...(fromDocument[index] ?? []),
    ]
    const taxMinor = sum(appliedTaxes.map(({ amountMinor }) => amountMinor))
    return {
      ...line,
      appliedTaxes,
      discountMinor,
      grossMinor,
      netMinor,
      sharedDiscountMinor: shared[index] ?? 0,
      taxMinor,
      totalMinor: exact(netMinor + taxMinor),
    }
  })

  return {
    discountMinor: sum(computed.map((line) => line.discountMinor + line.sharedDiscountMinor)),
    grossMinor: sum(computed.map((line) => line.grossMinor)),
    lines: computed,
    netMinor: sum(nets),
    taxMinor: sum(computed.map((line) => line.taxMinor)),
    totalMinor: sum(computed.map((line) => line.totalMinor)),
  }
}
