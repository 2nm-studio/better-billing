/** L'argent reçu : annoncé par `payments` ou enregistré à la main, pris une seule fois. */

import type { Context, DbReader, Ref, Row, TransactionWriter } from '../../../../core/index.js'
import { BillingError } from '../../../../core/index.js'
import type { getProfile } from '../../../directory/contract/index.js'
import { getPayment } from '../../../payments/contract/index.js'
import type { DocumentContent, PartyContent } from '../../contract/documents.js'
import { ReceiptIssued, SettlementUnallocated } from '../../contract/index.js'
import {
  allocationsTable,
  invoicesTable,
  operationsTable,
  settlementsTable,
} from '../../contract/tables.js'
import { freeze } from '../documents/freeze.js'
import { Invoice } from '../domain/invoice.js'
import { dayOf, formatNumber } from '../domain/numbering.js'
import { Settlement } from '../domain/settlement.js'
import type { InvoicingOptions, Issuing, Lookup, Numbering, Party } from '../settings.js'
import { lookupOf, resolveIssuer, resolveNumbering } from '../settings.js'
import { load, update } from '../store.js'
import { announce, nextRank, replayed } from './invoice.js'

type SettlementRow = Row<typeof settlementsTable.fields>
type Kind = SettlementRow['kind']

interface Money {
  readonly amountMinor: number
  readonly context: Ref | null
  readonly currency: string
  /** La facture visée, qu'elle existe ou non. */
  readonly invoiceId?: string | undefined
  readonly kind: Kind
  readonly paymentId: string
  readonly receivedAt: string
  /** À défaut d'une facture connue. */
  readonly recipient: Ref
}

const MAX_ALLOCATIONS = 100

const viewOf = async (db: DbReader, row: SettlementRow) => {
  const allocations = await db.list(allocationsTable, {
    limit: MAX_ALLOCATIONS,
    where: { settlementId: row.id },
  })
  const { id, ...fields } = row
  return {
    ...fields,
    // Une imputation détachée reste à zéro : elle n'est pas montrée.
    allocations: allocations
      .filter(({ amountMinor }) => amountMinor > 0)
      .map(({ amountMinor, invoiceId }) => ({ amountMinor, invoiceId })),
    settlementId: id,
  }
}

const viewById = async (db: DbReader, settlementId: string) => {
  const row = await db.find(settlementsTable, { id: settlementId })
  if (!row) {
    throw new BillingError('SETTLEMENT_NOT_FOUND', settlementId)
  }
  return await viewOf(db, row)
}

const configuredIssuer = async (options: InvoicingOptions): Promise<Party | undefined> => {
  try {
    return await resolveIssuer(options, undefined, 'receipt')
  } catch (error) {
    if (error instanceof BillingError && error.code === 'ISSUER_MISSING') {
      return
    }
    throw error
  }
}

/** Qui signe le reçu et à qui : lu avant la transaction, les réglages sont des fonctions. */
interface Signing {
  readonly issuer: PartyContent
  readonly numbering: Numbering
  readonly recipient: PartyContent
}

/**
 * Le reçu porte le numéro de l'émetteur de la facture, ou de celui des réglages.
 * Sans aucun des deux, pas de reçu : l'argent est gardé quand même.
 */
const signingFor = async (
  options: InvoicingOptions,
  db: DbReader,
  lookup: Lookup,
  { invoiceId, recipient }: { readonly invoiceId?: string | undefined; readonly recipient: Ref },
  now: Date,
): Promise<Signing | undefined> => {
  const invoice =
    invoiceId === undefined ? undefined : await db.find(invoicesTable, { id: invoiceId })
  const issuer = invoice
    ? { details: invoice.issuerDetails, ref: invoice.issuer }
    : await configuredIssuer(options)
  if (!issuer) {
    return
  }
  return {
    issuer,
    numbering: await resolveNumbering(options, {
      ...dayOf(now, options.timeZone ?? 'UTC'),
      documentType: 'receipt',
      issuer: issuer.ref,
    }),
    // Des détails absents ne retiennent pas l'argent : le reçu montre la référence.
    recipient: invoice
      ? { details: invoice.recipientDetails, ref: invoice.recipient }
      : { details: (await lookup(recipient)) ?? null, ref: recipient },
  }
}

const unallocatedReason = (
  target: { readonly currency: string } | null | undefined,
  currency: string,
) => {
  if (!target) {
    return 'invoice-not-found'
  }
  return target.currency === currency ? 'invoice-not-open' : 'currency-mismatch'
}

interface Receipt {
  readonly money: Money
  readonly number: string
  readonly recipient: Ref
  readonly settled: DocumentContent['invoice']
  readonly signing: Signing
}

/** Le contenu figé du reçu. */
const freezeReceipt = async (
  tx: TransactionWriter,
  settlementId: string,
  { money, number, recipient, settled, signing }: Receipt,
): Promise<void> => {
  const { amountMinor, currency, paymentId, receivedAt } = money
  await freeze(tx, 'receipt', settlementId, {
    amountMinor,
    currency,
    discountMinor: 0,
    invoice: settled,
    issuedAt: receivedAt,
    issuer: signing.issuer,
    lines: [],
    netMinor: amountMinor,
    number,
    paymentId,
    recipient: { details: signing.recipient.details, ref: recipient },
    state: 'paid',
    taxes: [],
    totalMinor: amountMinor,
  })
}

/** Dans la transaction : le règlement, son imputation et son reçu, ensemble. */
const take = async (
  tx: TransactionWriter,
  money: Money,
  signing: Signing | undefined,
): Promise<string> => {
  const known = await tx.find(settlementsTable, { paymentId: money.paymentId })
  if (known) {
    return known.id
  }
  const { amountMinor, currency, invoiceId, kind, paymentId } = money
  const target =
    invoiceId === undefined ? undefined : await tx.find(invoicesTable, { id: invoiceId })
  const stored = target && target.currency === currency ? await load(tx, target.id) : undefined
  const invoice = stored && Invoice.restore(stored.state)
  const settlement = Settlement.restore({ availableMinor: amountMinor })
  const taken = invoice ? settlement.imputeTo(invoice) : 0
  const recipient = target?.recipient ?? money.recipient
  const number = signing
    ? formatNumber(signing.numbering.format, await nextRank(tx, signing.numbering.sequenceId))
    : null
  const row = await tx.create(settlementsTable, {
    amountMinor,
    availableMinor: settlement.availableMinor,
    context: target ? target.context : money.context,
    currency,
    kind,
    number,
    paymentId,
    receivedAt: money.receivedAt,
    recipient,
  })
  const data = { amountMinor, currency, paymentId, recipient, settlementId: row.id }
  const about = { subject: `settlement/${row.id}` }
  if (stored && invoice && taken > 0) {
    await tx.create(allocationsTable, {
      amountMinor: taken,
      invoiceId: stored.id,
      settlementId: row.id,
    })
    await update(tx, { ...stored, state: invoice.state })
    await announce(tx, invoice, stored, money.receivedAt)
  } else if (invoiceId !== undefined) {
    const reason = unallocatedReason(target, currency)
    await tx.publish(SettlementUnallocated, { ...data, invoiceId, reason }, about)
  }
  if (signing && number !== null) {
    const settled =
      invoice && taken > 0
        ? {
            dueMinor: invoice.state.dueMinor,
            number: invoice.state.number ?? '',
            paidMinor: taken,
            totalMinor: invoice.state.totalMinor,
          }
        : undefined
    await freezeReceipt(tx, row.id, { money, number, recipient, settled, signing })
    await tx.publish(ReceiptIssued, { ...data, kind, number }, about)
  }
  return row.id
}

interface PaymentEvent {
  readonly data: {
    readonly amountMinor: number
    readonly currency: string
    readonly payer: Ref
    readonly paymentId: string
    readonly target: Ref
  }
  readonly time?: string | undefined
}

/** Seules les cibles `invoice` concernent ce plugin. */
export const paymentSucceeded = async (
  options: InvoicingOptions,
  ctx: Issuing,
  { data, time }: PaymentEvent,
): Promise<void> => {
  const { amountMinor, currency, payer, paymentId, target } = data
  if (target.type !== 'invoice') {
    return
  }
  const now = ctx.now()
  const signing = await signingFor(
    options,
    ctx.db,
    lookupOf(ctx),
    { invoiceId: target.id, recipient: payer },
    now,
  )
  await ctx.transaction(async (tx) => {
    await take(
      tx,
      {
        amountMinor,
        context: null,
        currency,
        invoiceId: target.id,
        kind: 'payment',
        paymentId,
        receivedAt: time ?? now.toISOString(),
        recipient: payer,
      },
      signing,
    )
  })
}

export interface MoneyRequest {
  readonly amountMinor?: number | undefined
  readonly currency?: string | undefined
  readonly idempotencyKey: string
  readonly paymentId: string
}

type Ctx = Context<never, typeof getPayment | typeof getProfile>

/** Avec `payments`, c'est lui qui dit le montant, et seul un paiement réussi compte. */
const amountOf = async (ctx: Ctx, request: MoneyRequest) => {
  const read = ctx.use(getPayment)
  const { amountMinor, currency, paymentId } = request
  if (!read) {
    if (amountMinor === undefined || currency === undefined) {
      throw new BillingError('PAYMENT_DETAILS_MISSING', 'give amountMinor and currency')
    }
    return { amountMinor, currency }
  }
  const payment = await read({ paymentId })
  if (!payment) {
    throw new BillingError('PAYMENT_NOT_FOUND', paymentId)
  }
  if (payment.status !== 'succeeded') {
    throw new BillingError('PAYMENT_NOT_SUCCEEDED', `the payment is ${payment.status}`)
  }
  if (
    (amountMinor !== undefined && amountMinor !== payment.amountMinor) ||
    (currency !== undefined && currency !== payment.currency)
  ) {
    throw new BillingError('PAYMENT_MISMATCH', 'the payment says otherwise')
  }
  return { amountMinor: payment.amountMinor, currency: payment.currency }
}

const record = async (
  options: InvoicingOptions,
  ctx: Ctx,
  command: 'recordAdvance' | 'recordPayment',
  request: MoneyRequest,
  about: Pick<Money, 'context' | 'invoiceId' | 'kind' | 'recipient'>,
) => {
  const { idempotencyKey: key, paymentId } = request
  const before = await replayed(ctx, command, key)
  if (before !== undefined) {
    return await viewById(ctx.db, before)
  }
  const known = await ctx.db.find(settlementsTable, { paymentId })
  // La somme d'un paiement déjà pris n'est pas relue.
  const amount = known ?? (await amountOf(ctx, request))
  const now = ctx.now()
  const signing = await signingFor(options, ctx.db, lookupOf(ctx), about, now)

  const settlementId = await ctx.transaction(async (tx) => {
    const done = await replayed({ db: tx }, command, key)
    if (done !== undefined) {
      return done
    }
    const id = await take(
      tx,
      {
        ...about,
        amountMinor: amount.amountMinor,
        currency: amount.currency,
        paymentId,
        receivedAt: now.toISOString(),
      },
      signing,
    )
    await tx.create(operationsTable, { command, documentId: id, key })
    return id
  })
  const view = await viewById(ctx.db, settlementId)
  const elsewhere =
    about.invoiceId !== undefined &&
    view.allocations.length > 0 &&
    !view.allocations.some(({ invoiceId }) => invoiceId === about.invoiceId)
  if (view.kind !== about.kind || elsewhere) {
    throw new BillingError('PAYMENT_ALREADY_RECORDED', paymentId)
  }
  return view
}

export const recordPayment = async (
  options: InvoicingOptions,
  ctx: Ctx,
  request: MoneyRequest & { readonly invoiceId: string },
) => {
  const invoice = await ctx.db.find(invoicesTable, { id: request.invoiceId })
  if (!invoice) {
    throw new BillingError('INVOICE_NOT_FOUND', request.invoiceId)
  }
  return await record(options, ctx, 'recordPayment', request, {
    context: invoice.context,
    invoiceId: invoice.id,
    kind: 'payment',
    recipient: invoice.recipient,
  })
}

export const recordAdvance = async (
  options: InvoicingOptions,
  ctx: Ctx,
  request: MoneyRequest & { readonly context?: Ref | undefined; readonly recipient: Ref },
) =>
  await record(options, ctx, 'recordAdvance', request, {
    context: request.context ?? null,
    kind: 'advance',
    recipient: request.recipient,
  })

export const listSettlements = async (
  ctx: { readonly db: DbReader },
  {
    limit,
    offset,
    recipient,
  }: {
    readonly limit: number
    readonly offset?: number | undefined
    readonly recipient?: Ref | undefined
  },
) => {
  const rows = await ctx.db.list(settlementsTable, {
    limit,
    offset: offset ?? 0,
    sortBy: { direction: 'desc', field: 'receivedAt' },
    where: recipient ? { recipient } : {},
  })
  return await Promise.all(rows.map(async (row) => await viewOf(ctx.db, row)))
}

export const settlementOfPayment = async (ctx: { readonly db: DbReader }, paymentId: string) => {
  const row = await ctx.db.find(settlementsTable, { paymentId })
  return row ? await viewOf(ctx.db, row) : null
}

export const settlementOf = async (ctx: { readonly db: DbReader }, settlementId: string) => {
  const row = await ctx.db.find(settlementsTable, { id: settlementId })
  return row ? await viewOf(ctx.db, row) : null
}
