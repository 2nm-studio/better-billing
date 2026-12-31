/** La mise en forme : montants et dates selon la langue, avant le gabarit. */
import type { Address, Profile } from '../../../directory/contract/index.js'
import type {
  DocumentContent,
  DocumentData,
  PartyContent,
  Signatory,
} from '../../contract/documents.js'
import type { InvoicingOptions } from '../settings.js'
import { missingFields } from '../settings.js'

export interface Presentation {
  readonly locale: string
  readonly required?: InvoicingOptions['required']
  readonly timeZone: string
}

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '')

const METHODS = {
  bank: 'Virement',
  cash: 'Espèces',
  mobile_money: 'Mobile Money',
  other: 'Autre',
} as const

const COUNTRY_CODE = /^[A-Z]{2}$/u

/** L'adresse comme on l'écrit sur une enveloppe ; le pays en toutes lettres. */
const addressLines = (address: Address | undefined, locale: string): string[] => {
  if (!address) {
    return []
  }
  const { city, country, line1, line2, postalCode, region } = address
  const place = [postalCode, city].filter(Boolean).join(' ')
  const countries = new Intl.DisplayNames(locale, { type: 'region' })
  const named = COUNTRY_CODE.test(country) ? (countries.of(country) ?? country) : country
  return [line1, line2, place, region, named]
    .filter((line) => line !== undefined && line !== '')
    .map(String)
}

export const signatory = (
  { details, ref }: PartyContent,
  { locale, required }: Pick<Presentation, 'locale' | 'required'>,
): Signatory => {
  const given = (details ?? {}) as Partial<Profile>
  const name = textOf(given.fullName) || textOf(given.name) || `${ref.type} ${ref.id}`
  const { address, emails = [], phones = [], taxId } = given
  const labelled = ({ label, value }: { label?: string | undefined; value: string }) =>
    label ? `${label} : ${value}` : value
  return {
    ...(address && { address }),
    emails,
    fullName: name,
    kind: given.kind ?? 'organization',
    legal: taxId ? `${name} · NIU ${taxId}` : name,
    lines: [
      ...addressLines(address, locale),
      ...phones.map(({ areaCode, countryCode, extension, label, number }) => {
        const area = areaCode ? ` (${areaCode})` : ''
        const poste = extension ? `, poste ${extension}` : ''
        return labelled({ label, value: `${countryCode}${area} ${number}${poste}` })
      }),
      ...emails.map(({ address: email, label }) => labelled({ label, value: email })),
    ],
    missing: missingFields(required, details),
    name,
    phones,
    ...(taxId && { taxId }),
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
    issuer: signatory(content.issuer, presentation),
    lines: content.lines.map((line) => ({
      amount: money(line.amountMinor),
      label: line.description,
      note: line.discountMinor > 0 ? `Réduction de ${money(line.discountMinor)}` : '',
      quantity: line.quantity,
      unit: money(line.unitAmountMinor),
    })),
    number: content.number,
    paidOn: format.instant(content.paidAt),
    recipient: signatory(content.recipient, presentation),
    method: content.method && METHODS[content.method],
    reason: content.reason,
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
