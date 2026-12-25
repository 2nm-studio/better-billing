/**
 * Les réglages : chacun est une valeur, ou une fonction appelée avant la
 * transaction. Ce qu'une fonction rend est vérifié comme le reste.
 */

import { z } from 'zod'
import type { Context, MountOptions, Ref, RepositorySettings } from '../../../core/index.js'
import { BillingError } from '../../../core/index.js'
import type { Kind } from '../../directory/contract/index.js'
import { getProfile, kindOf, normalized } from '../../directory/contract/index.js'
import type { invoicingRepository } from '../contract/index.js'
import type { invoiceIssuedMessage, receiptIssuedMessage } from '../contract/messages.js'
import { Currency, Details, RefSchema, TaxDefinition, Text } from '../contract/schemas.js'
import type { DocumentOptions } from './documents/settings.js'
import { checkDocumentOptions } from './documents/settings.js'
import type { Tax } from './domain/calculation.js'
import type { Day } from './domain/numbering.js'
import { dayOf } from './domain/numbering.js'

export interface DeliveryOptions {
  /** Vos textes, sous le même identifiant et la même entrée. */
  readonly messages?: {
    readonly invoiceIssued?: typeof invoiceIssuedMessage | undefined
    readonly receiptIssued?: typeof receiptIssuedMessage | undefined
  }
}

export type DocumentType = 'credit-note' | 'debit-note' | 'invoice' | 'quote' | 'receipt' | 'refund'

export type PartyDetails = z.infer<typeof Details>

export interface Party {
  readonly details: PartyDetails
  readonly ref: Ref
}

export type Setting<Value, Context> = Value | ((context: Context) => Value | Promise<Value>)

export interface TaxContext {
  readonly documentType: DocumentType
  readonly issuer: Ref
  readonly recipient: Ref
}

export interface DefaultTaxes {
  readonly document: readonly string[]
  readonly lines: readonly string[]
}

export type Taxes = Readonly<Record<string, z.infer<typeof TaxDefinition>>>

export interface Numbering {
  /** `{sequence}` ou `{sequence:4}` donne le rang. */
  readonly format: string
  readonly sequenceId: string
}

export interface NumberingContext extends Day {
  readonly documentType: DocumentType
  readonly issuer: Ref
}

export interface InvoicingOptions extends DocumentOptions, MountOptions {
  readonly currencies?: Setting<readonly string[], { readonly issuer: Ref }> | undefined
  readonly defaultCurrency?: Setting<string, { readonly issuer: Ref }> | undefined
  readonly defaultTaxes?: Setting<DefaultTaxes, TaxContext> | undefined
  /** Envoyer la facture et le reçu : demande `notifications`. */
  readonly delivery?: DeliveryOptions | undefined
  readonly issuer?:
    | Setting<
        Party | undefined,
        { readonly documentType: DocumentType; readonly issuer: Ref | undefined }
      >
    | undefined
  readonly numbering?: Setting<Numbering, NumberingContext> | undefined
  /** Le code de `receivables` pour votre ORM. */
  readonly repository?: RepositorySettings<typeof invoicingRepository> | undefined
  /** Sans ces champs, la facture est refusée ; brouillons et devis sont acceptés. */
  readonly required?: Required | undefined
  readonly taxes?: Setting<Taxes, TaxContext> | undefined
  /** Pour l'année, le mois et le jour d'un numéro. */
  readonly timeZone?: string | undefined
}

const Schemas = {
  currencies: z.array(Currency).min(1),
  defaultCurrency: Currency,
  defaultTaxes: z.object({ document: z.array(Text), lines: z.array(Text) }),
  issuer: z.object({ details: Details, ref: RefSchema }),
  numbering: z.object({ format: z.string().includes('{sequence'), sequenceId: Text }),
  taxes: z.record(Text, TaxDefinition),
}

const invalid = (name: string): BillingError =>
  new BillingError('SETTINGS_INVALID', `invoicing.${name}`)

const check = <S extends z.ZodType>(schema: S, value: unknown, name: string): z.output<S> => {
  const result = schema.safeParse(value)
  if (!result.success) {
    throw invalid(name)
  }
  return result.data
}

/** Au démarrage : une valeur fixe fausse ne doit pas attendre le premier appel. */
export const checkOptions = (options: InvoicingOptions): void => {
  checkDocumentOptions(options)
  for (const [name, schema] of Object.entries(Schemas)) {
    const value: unknown = Reflect.get(options, name)
    if (value !== undefined && typeof value !== 'function') {
      check(schema, value, name)
    }
  }
  if (options.timeZone !== undefined) {
    try {
      dayOf(new Date(0), options.timeZone)
    } catch (error) {
      throw Object.assign(invalid('timeZone'), { cause: error })
    }
  }
}

const read = async <Value, Context>(
  setting: Setting<Value, Context> | undefined,
  context: Context,
): Promise<Value | undefined> =>
  typeof setting === 'function' ? await Reflect.apply(setting, undefined, [context]) : setting

export interface PartyInput {
  readonly details?: PartyDetails | undefined
  readonly ref?: Ref | undefined
}

/** La fiche telle qu'on la fige : nom complet composé, adresse incomplète retirée. */
export const frozen = (ref: Ref, details: PartyDetails): PartyDetails =>
  normalized((details.kind as Kind | undefined) ?? kindOf(ref.type, details), details)

/** Les champs de la fiche que vos factures exigent, par forme ; un nom l'est toujours. */
export type RequiredField =
  | 'address'
  | 'address.line2'
  | 'address.postalCode'
  | 'address.region'
  | 'emails'
  | 'firstName'
  | 'lastName'
  | 'legalForm'
  | 'phones'
  | 'taxId'

export type Required = Readonly<Partial<Record<Kind, readonly RequiredField[]>>>

export const missingFields = (
  required: Required | undefined,
  details: Readonly<Record<string, unknown>> | null | undefined,
): RequiredField[] => {
  const kind = details?.kind === 'user' ? 'user' : 'organization'
  return (required?.[kind] ?? []).filter((field) => {
    let value: unknown = details
    for (const key of field.split('.')) {
      value = (value as Record<string, unknown> | undefined)?.[key]
    }
    return Array.isArray(value) ? value.length === 0 : !value
  })
}

export const requireComplete = (required: Required | undefined, party: Party): void => {
  const missing = missingFields(required, party.details)
  if (missing.length > 0) {
    throw new BillingError(
      'RECIPIENT_DETAILS_INCOMPLETE',
      `${party.ref.type}/${party.ref.id}: ${missing.join(', ')}`,
    )
  }
}

const sameRef = (left: Ref, right: Ref): boolean => left.type === right.type && left.id === right.id

export const resolveIssuer = async (
  options: InvoicingOptions,
  given: PartyInput | undefined,
  documentType: DocumentType,
): Promise<Party> => {
  if (given?.ref && given.details) {
    return { details: frozen(given.ref, given.details), ref: given.ref }
  }
  const found = await read(options.issuer, { documentType, issuer: given?.ref })
  const configured = found === undefined ? undefined : check(Schemas.issuer, found, 'issuer')
  if (!configured || (given?.ref && !sameRef(given.ref, configured.ref))) {
    throw new BillingError('ISSUER_MISSING', 'no issuer was given or configured')
  }
  return {
    details: frozen(configured.ref, given?.details ?? configured.details),
    ref: configured.ref,
  }
}

/** Les coordonnées que l'annuaire connaît, ou rien. */
export type Lookup = (ref: Ref) => Promise<PartyDetails | undefined>

/** Le contexte d'une écriture qui peut lire l'annuaire. */
export type Issuing = Context<never, typeof getProfile>

export const lookupOf = (ctx: Pick<Issuing, 'use'>): Lookup => {
  const get = ctx.use(getProfile)
  return async ({ id, type }) => {
    const found = await get?.({ id, type })
    if (!found) {
      return
    }
    const { id: _id, type: _type, ...details } = found
    return details
  }
}

export const resolveRecipient = async (
  given: { readonly details?: PartyDetails | undefined; readonly ref: Ref },
  lookup: Lookup,
): Promise<Party> => {
  if (given.details) {
    return { details: frozen(given.ref, given.details), ref: given.ref }
  }
  const found = await lookup(given.ref)
  if (!found) {
    throw new BillingError('RECIPIENT_DETAILS_MISSING', `${given.ref.type}/${given.ref.id}`)
  }
  return { details: check(Details, found, 'recipient'), ref: given.ref }
}

export interface Rules {
  readonly currency: string
  readonly taxes: { readonly document: readonly Tax[]; readonly lines: readonly (readonly Tax[])[] }
}

/** La devise et les taxes d'un document, d'après l'appel puis les réglages. */
export const resolveRules = async (
  options: InvoicingOptions,
  context: TaxContext,
  given: {
    readonly currency?: string | undefined
    readonly lines: readonly { readonly taxes?: readonly string[] | undefined }[]
    readonly taxes?: readonly string[] | undefined
  },
): Promise<Rules> => {
  const { issuer } = context
  const fallback = await read(options.defaultCurrency, { issuer })
  const currency =
    given.currency ??
    (fallback === undefined
      ? undefined
      : check(Schemas.defaultCurrency, fallback, 'defaultCurrency'))
  const accepted = await read(options.currencies, { issuer })
  const currencies =
    accepted === undefined ? [fallback] : check(Schemas.currencies, accepted, 'currencies')
  if (currency === undefined || !currencies.includes(currency)) {
    throw new BillingError('CURRENCY_UNSUPPORTED', currency ?? 'no currency')
  }

  const defined = check(Schemas.taxes, (await read(options.taxes, context)) ?? {}, 'taxes')
  const defaults = check(
    Schemas.defaultTaxes,
    (await read(options.defaultTaxes, context)) ?? { document: [], lines: [] },
    'defaultTaxes',
  )
  const named = (codes: readonly string[]): readonly Tax[] =>
    codes.map((code) => {
      const tax = Object.hasOwn(defined, code) ? defined[code] : undefined
      if (!tax) {
        throw new BillingError('TAX_UNKNOWN', code)
      }
      return { ...tax, code }
    })
  return {
    currency,
    taxes: {
      document: named(given.taxes ?? defaults.document),
      lines: given.lines.map((line) => named(line.taxes ?? defaults.lines)),
    },
  }
}

const PREFIXES: Readonly<Record<DocumentType, string>> = {
  'credit-note': 'CN',
  'debit-note': 'DN',
  invoice: 'INV',
  quote: 'QT',
  receipt: 'RC',
  refund: 'RF',
}

export const resolveNumbering = async (
  options: InvoicingOptions,
  context: NumberingContext,
): Promise<Numbering> =>
  check(
    Schemas.numbering,
    (await read(options.numbering, context)) ?? {
      format: `${PREFIXES[context.documentType]}-{sequence:6}`,
      sequenceId: `${context.issuer.type}-${context.issuer.id}-${context.documentType}`,
    },
    'numbering',
  )
