/** La mise en forme : montants et dates selon la langue, avant le gabarit. */
import type {
  DocumentContent,
  DocumentData,
  PartyContent,
  Signatory,
} from '../../contract/documents.js'

export interface Presentation {
  readonly locale: string
  readonly timeZone: string
}

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '')

const signatory = ({ details, ref }: PartyContent): Signatory => {
  const name = textOf(details?.name) || `${ref.type} ${ref.id}`
  const taxId = textOf(details?.taxId)
  return {
    legal: taxId ? `${name} · NIU ${taxId}` : name,
    lines: [details?.address, details?.phone, details?.email].map(textOf).filter(Boolean),
    name,
  }
}

const formats = (currency: string, { locale, timeZone }: Presentation) => {
  const amounts = new Intl.NumberFormat(locale, { currency, style: 'currency' })
  const unit = 10 ** (amounts.resolvedOptions().maximumFractionDigits ?? 0)
  const instant = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone })
  const day = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' })
  return {
    day: (value: string | null | undefined) => (value ? day.format(new Date(value)) : undefined),
    instant: (value: string | undefined) => (value ? instant.format(new Date(value)) : undefined),
    money: (minor: number) => amounts.format(minor / unit),
    percent: (rateBp: number) =>
      new Intl.NumberFormat(locale, { maximumFractionDigits: 2, style: 'percent' }).format(
        rateBp / 10_000,
      ),
  }
}

export const dataOf = (content: DocumentContent, presentation: Presentation) => {
  const format = formats(content.currency, presentation)
  const { money } = format
  const subtotal = content.netMinor + content.discountMinor
  const totals: (readonly [string, string])[] = [
    ['Sous-total', money(subtotal)],
    ...(content.discountMinor > 0
      ? [['Réduction', `−${money(content.discountMinor)}`] as const]
      : []),
    ['Total hors taxes', money(content.netMinor)],
    ...content.taxes.map(
      (tax) => [`${tax.label} ${format.percent(tax.rateBp)}`, money(tax.amountMinor)] as const,
    ),
  ]
  const { invoice } = content
  return {
    amount: content.amountMinor === undefined ? undefined : money(content.amountMinor),
    dueOn: format.day(content.dueOn),
    issuedAt: content.issuedAt,
    issuedOn: format.instant(content.issuedAt) ?? '',
    issuer: signatory(content.issuer),
    lines: content.lines.map((line) => ({
      amount: money(line.amountMinor),
      label: line.description,
      note: line.discountMinor > 0 ? `Réduction de ${money(line.discountMinor)}` : '',
      quantity: line.quantity,
      unit: money(line.unitAmountMinor),
    })),
    number: content.number,
    paidOn: format.instant(content.paidAt),
    recipient: signatory(content.recipient),
    reference: content.paymentId,
    settles: invoice && {
      due: money(invoice.dueMinor),
      number: invoice.number,
      paid: money(invoice.paidMinor),
      total: money(invoice.totalMinor),
    },
    state: content.state,
    total: money(content.totalMinor),
    totals,
    validUntil: format.day(content.validUntil),
    voidedOn: format.instant(content.voidedAt),
  } satisfies Omit<DocumentData, 'colors' | 'logo' | 'paymentUrl' | 'variables'>
}
