/** Les moyens déclarés : votre banque et votre numéro, dans une forme fixée ici. */
import { BillingError } from '../../../core/index.js'
import type { PaymentOption } from '../contract/index.js'

export const FORMATS = ['text', 'markdown', 'html'] as const

export interface Instructions {
  readonly format: (typeof FORMATS)[number]
  /** Rendu tel quel : un HTML n'est pas nettoyé. */
  readonly value: string
}

export interface ManualMethod {
  readonly country?: string | undefined
  readonly currencies: readonly string[]
  readonly family: PaymentOption['family']
  readonly instructions: (asked: { amountMinor: number; currency: string }) => Instructions
  readonly label: string
  /** L'adresse d'une image ; absente, la page montre l'icône de la catégorie. */
  readonly logo?: string | undefined
  readonly method: string
}

interface Declared {
  readonly country: string
  readonly currencies: readonly string[]
  readonly holder: string
  /** Remplace les consignes ; `{{…}}` désigne une valeur déclarée ou le montant. */
  readonly instructions?: Instructions | undefined
  readonly label?: string | undefined
  /** Le logo de la banque ou de l'opérateur : une adresse que la page peut charger. */
  readonly logo?: string | undefined
  /** L'identifiant du bouton : à donner si deux moyens se ressemblent. */
  readonly method?: string | undefined
}

const PLACEHOLDER = /\{\{\s*(?<name>[^{}\s]*)\s*\}\}/gu

const HTML: Readonly<Record<string, string>> = {
  '"': '&quot;',
  '&': '&amp;',
  "'": '&#39;',
  '<': '&lt;',
  '>': '&gt;',
}

const invalid = (detail: string) =>
  new BillingError('SETTINGS_INVALID', `SETTINGS_INVALID: ${detail}`)

/** « 25 000 FCFA » : la monnaie dit combien de décimales porte la plus petite unité. */
const written = (amountMinor: number, currency: string): string => {
  const format = new Intl.NumberFormat('fr-FR', { currency, style: 'currency' })
  const decimals = format.resolvedOptions().maximumFractionDigits ?? 0
  return format.format(amountMinor / 10 ** decimals)
}

const checkNorms = ({ country, currencies }: Declared): void => {
  if (!new Intl.DisplayNames(['en'], { fallback: 'none', type: 'region' }).of(country)) {
    throw invalid(`country ${country} is not in ISO 3166-1`)
  }
  const unknown = currencies.find((code) => !Intl.supportedValuesOf('currency').includes(code))
  if (unknown || currencies.length === 0) {
    throw invalid(`currency ${unknown ?? '(none)'} is not in ISO 4217`)
  }
}

const slug = (value: string): string =>
  value
    .normalize('NFD')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, '_')
    .replaceAll(/^_|_$/gu, '')

/** Vérifie le gabarit tout de suite : le payeur ne doit jamais voir un emplacement vide. */
const filling = ({ format, value }: Instructions, values: Readonly<Record<string, string>>) => {
  const known = new Set([...Object.keys(values), 'amount', 'currency'])
  for (const [, name = ''] of value.matchAll(PLACEHOLDER)) {
    if (!known.has(name)) {
      throw invalid(`unknown placeholder {{${name}}}, known: ${[...known].join(', ')}`)
    }
  }
  return ({ amountMinor, currency }: { amountMinor: number; currency: string }): Instructions => {
    const filled: Readonly<Record<string, string>> = {
      ...values,
      amount: written(amountMinor, currency),
      currency,
    }
    const escaped = (text: string): string =>
      format === 'html' ? text.replaceAll(/["&'<>]/gu, (char) => HTML[char] ?? char) : text
    return {
      format,
      value: value.replaceAll(PLACEHOLDER, (_match, name: string) => escaped(filled[name] ?? '')),
    }
  }
}

const declare = (
  declared: Declared,
  kind: {
    readonly family: ManualMethod['family']
    readonly label: string
    readonly prefix: string
    readonly template: string
    readonly values: Readonly<Record<string, string>>
  },
  name: string,
): ManualMethod => {
  checkNorms(declared)
  const { country, currencies, instructions, label, logo, method } = declared
  return {
    country,
    currencies,
    family: kind.family,
    instructions: filling(instructions ?? { format: 'text', value: kind.template }, kind.values),
    label: label ?? kind.label,
    logo,
    method: method ?? `${kind.prefix}_${slug(name)}_${country.toLowerCase()}`,
  }
}

/** Le payeur vire sur votre compte, puis donne sa référence. */
export const bankTransfer = (
  declared: Declared & { readonly account: string; readonly bank: string },
): ManualMethod => {
  const { account, bank, holder } = declared
  return declare(
    declared,
    {
      family: 'bank',
      label: `Virement ${bank}`,
      prefix: 'bank_transfer',
      template: 'Virez {{amount}} à {{holder}}, {{bank}}, compte {{account}}.',
      values: { account, bank, holder },
    },
    bank,
  )
}

/** Le payeur envoie à votre numéro, hors de l'application, puis donne sa référence. */
export const mobileMoneyTransfer = (
  declared: Declared & { readonly operator: string; readonly phone: string },
): ManualMethod => {
  const { holder, operator, phone } = declared
  return declare(
    declared,
    {
      family: 'mobile_money',
      label: operator,
      prefix: 'mobile_money',
      template: 'Envoyez {{amount}} par {{operator}} au {{phone}} ({{holder}}).',
      values: { holder, operator, phone },
    },
    operator,
  )
}

/** Deux boutons de même identifiant seraient indiscernables au moment de payer. */
export const assertDistinct = (methods: readonly ManualMethod[]): void => {
  const seen = new Set<string>()
  for (const { method } of methods) {
    if (seen.has(method)) {
      throw invalid(`two methods are named ${method}`)
    }
    seen.add(method)
  }
}
