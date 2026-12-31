/** Rendre de l'argent : numéroté, figé, et jamais plus que ce qui a été reçu. */

import type { z } from 'zod'
import type { DbReader, Row, TransactionWriter } from '../../../../core/index.js'
import { BillingError } from '../../../../core/index.js'
import { RefundRecorded } from '../../contract/index.js'
import type { RefundInput } from '../../contract/schemas.js'
import { operationsTable, refundsTable, settlementsTable } from '../../contract/tables.js'
import { freeze } from '../documents/freeze.js'
import { Invoice } from '../domain/invoice.js'
import { dayOf, formatNumber } from '../domain/numbering.js'
import type { InvoicingOptions, Issuing } from '../settings.js'
import { lookupOf, resolveIssuer, resolveNumbering } from '../settings.js'
import { load, update } from '../store.js'
import { release } from './impute.js'
import { announce, nextRank, replayed } from './invoice.js'

type Request = z.output<typeof RefundInput>

const viewOf = ({
  id,
  invoiceId,
  reference,
  settlementId,
  ...row
}: Row<typeof refundsTable.fields>) => ({
  ...row,
  invoiceId: invoiceId ?? null,
  reference: reference ?? null,
  refundId: id,
  settlementId: settlementId ?? null,
})

const viewById = async (db: DbReader, id: string) => {
  const row = await db.find(refundsTable, { id })
  if (!row) {
    throw new BillingError('REFUND_NOT_FOUND', id)
  }
  return viewOf(row)
}

const tooMuch = (asked: number, left: number) => {
  if (left <= 0) {
    throw new BillingError('NOTHING_TO_REFUND', 'there is no money to give back')
  }
  if (asked > left) {
    throw new BillingError('REFUND_TOO_LARGE', `${asked} is more than the ${left} left`)
  }
}

/** Sort l'argent d'un encaissement. */
const withdraw = async (tx: TransactionWriter, settlementId: string, amountMinor: number) => {
  const settlement = await tx.find(settlementsTable, { id: settlementId })
  if (!settlement) {
    throw new BillingError('SETTLEMENT_NOT_FOUND', settlementId)
  }
  tooMuch(amountMinor, settlement.availableMinor)
  await tx.updateMany(settlementsTable, {
    set: { availableMinor: settlement.availableMinor - amountMinor },
    where: { id: settlementId },
  })
  return settlement
}

/** Le trop-perçu quitte la facture, puis les encaissements qui l'avaient apporté. */
const fromInvoice = async (
  tx: TransactionWriter,
  invoiceId: string,
  { amountMinor, currency }: Request,
  at: string,
) => {
  const stored = await load(tx, invoiceId)
  const invoice = Invoice.restore(stored.state)
  if (invoice.state.currency !== currency) {
    throw new BillingError('CURRENCY_MISMATCH', `the invoice is in ${invoice.state.currency}`)
  }
  tooMuch(amountMinor, invoice.state.overpaidMinor)
  invoice.release(amountMinor)
  for (const freed of await release(tx, invoiceId, amountMinor)) {
    // biome-ignore lint/performance/noAwaitInLoops: une transaction, écriture après écriture
    await withdraw(tx, freed.settlementId, freed.amountMinor)
  }
  await update(tx, { ...stored, state: invoice.state })
  await announce(tx, invoice, stored, at)
  return stored.header.recipient
}

const fromSettlement = async (
  tx: TransactionWriter,
  settlementId: string,
  { amountMinor, currency }: Request,
) => {
  const settlement = await withdraw(tx, settlementId, amountMinor)
  if (settlement.currency !== currency) {
    throw new BillingError('CURRENCY_MISMATCH', `the money is in ${settlement.currency}`)
  }
  return settlement.recipient
}

/** Qui signe la pièce et à qui : lu avant la transaction, les réglages sont des fonctions. */
const signingFor = async (options: InvoicingOptions, ctx: Issuing, request: Request) => {
  const { source } = request
  const invoice = 'invoiceId' in source ? (await load(ctx.db, source.invoiceId)).header : undefined
  const settlement =
    'settlementId' in source
      ? await ctx.db.find(settlementsTable, { id: source.settlementId })
      : undefined
  const recipient = invoice?.recipient ?? settlement?.recipient
  if (!recipient) {
    throw new BillingError('SETTLEMENT_NOT_FOUND', 'unknown source of money')
  }
  const issuer = invoice
    ? { details: invoice.issuerDetails, ref: invoice.issuer }
    : await resolveIssuer(options, undefined, 'refund')
  const details = invoice ? invoice.recipientDetails : await lookupOf(ctx)(recipient)
  const numbering = await resolveNumbering(options, {
    ...dayOf(ctx.now(), options.timeZone ?? 'UTC'),
    documentType: 'refund',
    issuer: issuer.ref,
  })
  return { details: details ?? null, issuer, numbering }
}

export const recordRefund = async (options: InvoicingOptions, ctx: Issuing, request: Request) => {
  const { idempotencyKey: key, source } = request
  const before = await replayed(ctx, 'recordRefund', key)
  if (before !== undefined) {
    return await viewById(ctx.db, before)
  }
  const signing = await signingFor(options, ctx, request)
  const at = ctx.now().toISOString()

  const refundId = await ctx.transaction(async (tx) => {
    const done = await replayed({ db: tx }, 'recordRefund', key)
    if (done !== undefined) {
      return done
    }
    const recipient =
      'invoiceId' in source
        ? await fromInvoice(tx, source.invoiceId, request, at)
        : await fromSettlement(tx, source.settlementId, request)
    const { amountMinor, currency, method, reason, reference } = request
    const number = formatNumber(
      signing.numbering.format,
      await nextRank(tx, signing.numbering.sequenceId),
    )
    const row = await tx.create(refundsTable, {
      amountMinor,
      currency,
      method,
      number,
      reason,
      recipient,
      reference: reference ?? null,
      refundedAt: at,
      ...source,
    })
    await freeze(tx, 'refund', row.id, {
      amountMinor,
      currency,
      discountMinor: 0,
      issuedAt: at,
      issuer: signing.issuer,
      lines: [],
      method,
      netMinor: amountMinor,
      number,
      paymentId: reference,
      reason,
      recipient: { details: signing.details, ref: recipient },
      state: 'paid',
      taxes: [],
      totalMinor: amountMinor,
    })
    await tx.create(operationsTable, { command: 'recordRefund', documentId: row.id, key })
    await tx.publish(RefundRecorded, {
      amountMinor,
      currency,
      number,
      recipient,
      refundId: row.id,
    })
    return row.id
  })
  return await viewById(ctx.db, refundId)
}

export const listRefunds = async (
  ctx: { readonly db: DbReader },
  {
    limit,
    offset,
    recipient,
  }: {
    readonly limit: number
    readonly offset?: number | undefined
    readonly recipient?: { readonly id: string; readonly type: string } | undefined
  },
) => {
  const rows = await ctx.db.list(refundsTable, {
    limit,
    offset: offset ?? 0,
    sortBy: { direction: 'desc', field: 'refundedAt' },
    where: recipient ? { recipient } : {},
  })
  return rows.map(viewOf)
}
