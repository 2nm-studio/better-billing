/** Les avoirs et les notes de débit : un document à part, qui corrige une facture émise. */

import type { DbReader } from '../../../../core/index.js'
import { BillingError } from '../../../../core/index.js'
import { CreditNoteIssued, DebitNoteIssued } from '../../contract/index.js'
import { MAX_LINES } from '../../contract/schemas.js'
import { adjustmentsTable, linesTable, operationsTable, taxesTable } from '../../contract/tables.js'
import { freeze, linesOf, taxesOf } from '../documents/freeze.js'
import type { DocumentContent, Tax } from '../domain/calculation.js'
import { calculate } from '../domain/calculation.js'
import { Invoice } from '../domain/invoice.js'
import { formatNumber } from '../domain/numbering.js'
import type { InvoicingOptions, Issuing } from '../settings.js'
import { lookupOf } from '../settings.js'
import { insertLines, load, update } from '../store.js'
import type { DocumentRequest } from './invoice.js'
import { announce, nextRank, numberingOf, prepare, replayed } from './invoice.js'

type Kind = 'credit' | 'debit'

export interface AdjustmentRequest {
  readonly idempotencyKey: string
  readonly invoiceId: string
  readonly lines: DocumentRequest['lines']
  readonly reason: string
}

const view = async (db: DbReader, adjustmentId: string, currency: string) => {
  const row = await db.find(adjustmentsTable, { id: adjustmentId })
  if (!row) {
    throw new BillingError('ADJUSTMENT_NOT_FOUND', adjustmentId)
  }
  const where = { documentId: adjustmentId }
  const lines = await db.list(linesTable, {
    limit: MAX_LINES,
    sortBy: { direction: 'asc', field: 'position' },
    where,
  })
  const taxes = await db.list(taxesTable, {
    limit: MAX_LINES * 10,
    sortBy: { direction: 'asc', field: 'position' },
    where,
  })
  const { id, ...amounts } = row
  return {
    ...amounts,
    adjustmentId: id,
    currency,
    lines: lines.map((line) => ({
      description: line.description,
      discount: line.discount,
      discountMinor: line.discountMinor,
      grossMinor: line.grossMinor,
      netMinor: line.netMinor,
      quantity: line.quantity,
      sharedDiscountMinor: line.sharedDiscountMinor,
      source: line.source,
      taxes: taxes
        .filter((tax) => tax.lineId === line.id)
        .map(({ amountMinor, baseMinor, code, label, rateBp, scope }) => ({
          amountMinor,
          baseMinor,
          code,
          label,
          rateBp,
          scope,
        })),
      taxMinor: line.taxMinor,
      totalMinor: line.totalMinor,
      unitAmountMinor: line.unitAmountMinor,
    })),
  }
}

/** Un taux déjà appliqué par la facture reste celui de sa correction. */
const atRatesOf = (invoice: DocumentContent, content: DocumentContent): DocumentContent => {
  const applied = [...(invoice.taxes ?? []), ...invoice.lines.flatMap((line) => line.taxes)]
  const frozen = (tax: Tax): Tax => applied.find(({ code }) => code === tax.code) ?? tax
  return {
    ...content,
    lines: content.lines.map((line) => ({ ...line, taxes: line.taxes.map(frozen) })),
    taxes: content.taxes?.map(frozen),
  }
}

export const issueAdjustment = async (
  options: InvoicingOptions,
  ctx: Issuing,
  kind: Kind,
  request: AdjustmentRequest,
) => {
  const { idempotencyKey: key, invoiceId } = request
  const command = kind === 'credit' ? 'issueCreditNote' : 'issueDebitNote'
  const documentType = kind === 'credit' ? 'credit-note' : 'debit-note'
  const { header, state } = await load(ctx.db, invoiceId)
  const before = await replayed(ctx, command, key)
  if (before !== undefined) {
    return await view(ctx.db, before, state.currency)
  }
  // La devise et les parties sont celles de la facture corrigée, pas un choix de l'appel.
  const prepared = await prepare(
    options,
    lookupOf(ctx),
    {
      currency: state.currency,
      issuer: { details: header.issuerDetails ?? undefined, ref: header.issuer },
      lines: request.lines,
      recipient: { details: header.recipientDetails ?? undefined, ref: header.recipient },
    },
    'resolved',
  )
  const amounts = calculate(atRatesOf(state, prepared.content))
  const now = ctx.now()
  const numbering = await numberingOf(options, header.issuer, now, documentType)

  const adjustmentId = await ctx.transaction(async (tx) => {
    const done = await replayed({ db: tx }, command, key)
    if (done !== undefined) {
      return done
    }
    const stored = await load(tx, invoiceId)
    const invoice = Invoice.restore(stored.state)
    invoice[kind](amounts.totalMinor)
    const number = formatNumber(numbering.format, await nextRank(tx, numbering.sequenceId))
    const row = await tx.create(adjustmentsTable, {
      discountMinor: amounts.discountMinor,
      grossMinor: amounts.grossMinor,
      invoiceId,
      issuedAt: now.toISOString(),
      kind,
      netMinor: amounts.netMinor,
      number,
      reason: request.reason,
      taxMinor: amounts.taxMinor,
      totalMinor: amounts.totalMinor,
    })
    await insertLines(
      tx,
      { documentId: row.id, documentType },
      amounts.lines.map((line) => ({ ...line, dueMinor: 0 })),
    )
    await update(tx, { ...stored, state: invoice.state })
    await freeze(tx, documentType, row.id, {
      currency: invoice.state.currency,
      discountMinor: amounts.discountMinor,
      invoice: {
        dueMinor: invoice.state.dueMinor,
        number: invoice.state.number ?? '',
        paidMinor: invoice.state.paidMinor,
        totalMinor: invoice.state.totalMinor,
      },
      issuedAt: now.toISOString(),
      issuer: { details: stored.header.issuerDetails, ref: stored.header.issuer },
      lines: linesOf(amounts.lines),
      netMinor: amounts.netMinor,
      number,
      reason: request.reason,
      recipient: { details: stored.header.recipientDetails, ref: stored.header.recipient },
      state: 'open',
      taxes: taxesOf(amounts.lines),
      totalMinor: amounts.totalMinor,
    })
    await tx.create(operationsTable, { command, documentId: row.id, key })
    await tx.publish(
      kind === 'credit' ? CreditNoteIssued : DebitNoteIssued,
      {
        adjustmentId: row.id,
        currency: invoice.state.currency,
        invoiceId,
        number,
        recipient: stored.header.recipient,
        totalMinor: amounts.totalMinor,
      },
      { subject: `invoice/${invoiceId}` },
    )
    await announce(tx, invoice, stored, now.toISOString())
    return row.id
  })
  return await view(ctx.db, adjustmentId, state.currency)
}

export const listAdjustments = async (
  ctx: { readonly db: DbReader },
  { limit, offset }: { readonly limit: number; readonly offset?: number | undefined },
) => {
  const rows = await ctx.db.list(adjustmentsTable, {
    limit,
    offset: offset ?? 0,
    sortBy: { direction: 'desc', field: 'issuedAt' },
  })
  return rows.map(({ id, invoiceId, issuedAt, kind, number, reason, totalMinor }) => ({
    adjustmentId: id,
    invoiceId,
    issuedAt,
    kind,
    number,
    reason,
    totalMinor,
  }))
}
