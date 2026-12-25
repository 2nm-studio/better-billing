/** Les commandes du devis, et sa conversion en facture. */

import type { DbReader, Row, TransactionWriter } from '../../../../core/index.js'
import { BillingError } from '../../../../core/index.js'
import { QuoteConverted, QuoteIssued } from '../../contract/index.js'
import { operationsTable, quotesTable } from '../../contract/tables.js'
import { linesOf as documentLines, freeze, taxesOf } from '../documents/freeze.js'
import { Invoice } from '../domain/invoice.js'
import { dayOf, formatNumber } from '../domain/numbering.js'
import type { QuoteState } from '../domain/quote.js'
import { Quote } from '../domain/quote.js'
import type { InvoicingOptions, Issuing, Party } from '../settings.js'
import { lookupOf, requireComplete } from '../settings.js'
import type { Header } from '../store.js'
import { insert, insertLines, load, loadLines, replaceLines } from '../store.js'
import { lineOf, viewOf } from '../view.js'
import { allocate, imputeAvailable } from './impute.js'
import type { DocumentRequest } from './invoice.js'
import { announce, nextRank, numberingOf, prepare, replayed } from './invoice.js'

export type QuoteRequest = DocumentRequest & { readonly validUntil?: string | undefined }

type QuoteRow = Row<typeof quotesTable.fields>

const headerOf = (row: QuoteRow): Header => ({
  context: row.context,
  dueOn: null,
  issuer: row.issuer,
  issuerDetails: row.issuerDetails,
  recipient: row.recipient,
  recipientDetails: row.recipientDetails,
})

const columnsOf = (
  { context, issuer, issuerDetails, recipient, recipientDetails }: Header,
  state: QuoteState,
) => ({
  context,
  currency: state.currency,
  discount: state.discount ?? null,
  discountMinor: state.discountMinor,
  grossMinor: state.grossMinor,
  invoiceId: state.invoiceId ?? null,
  issuedAt: state.issuedAt ?? null,
  issuer,
  issuerDetails,
  netMinor: state.netMinor,
  number: state.number ?? null,
  recipient,
  recipientDetails,
  status: state.status,
  taxMinor: state.taxMinor,
  totalMinor: state.totalMinor,
  validUntil: state.validUntil ?? null,
})

export const quoteRowOf = async (db: DbReader, quoteId: string): Promise<QuoteRow> => {
  const row = await db.find(quotesTable, { id: quoteId })
  if (!row) {
    throw new BillingError('QUOTE_NOT_FOUND', quoteId)
  }
  return row
}

const loadQuote = async (db: DbReader, quoteId: string) => {
  const row = await quoteRowOf(db, quoteId)
  const { documentTaxes, lines } = await loadLines(db, quoteId)
  const state: QuoteState = {
    currency: row.currency,
    discount: row.discount ?? undefined,
    discountMinor: row.discountMinor,
    grossMinor: row.grossMinor,
    invoiceId: row.invoiceId ?? undefined,
    issuedAt: row.issuedAt ?? undefined,
    lines,
    netMinor: row.netMinor,
    number: row.number ?? undefined,
    status: row.status,
    taxes: documentTaxes,
    taxMinor: row.taxMinor,
    totalMinor: row.totalMinor,
    validUntil: row.validUntil ?? undefined,
  }
  return { header: headerOf(row), id: quoteId, state }
}

export const quoteSummaryOf = ({
  createdAt: _createdAt,
  id,
  issuer,
  issuerDetails,
  recipient,
  recipientDetails,
  ...row
}: QuoteRow) => ({
  ...row,
  issuer: { details: issuerDetails, ref: issuer },
  quoteId: id,
  recipient: { details: recipientDetails, ref: recipient },
})

export const quoteView = async (db: DbReader, quoteId: string) => {
  const row = await quoteRowOf(db, quoteId)
  const { lines } = await loadLines(db, quoteId)
  return {
    ...quoteSummaryOf(row),
    lines: lines.map(({ dueMinor: _dueMinor, ...line }) => lineOf(line)),
  }
}

const linesOf = (state: QuoteState) => state.lines.map((line) => ({ ...line, dueMinor: 0 }))

const insertQuote = async (
  tx: TransactionWriter,
  header: Header,
  state: QuoteState,
  createdAt: string,
): Promise<string> => {
  const row = await tx.create(quotesTable, { ...columnsOf(header, state), createdAt })
  await insertLines(tx, { documentId: row.id, documentType: 'quote' }, linesOf(state))
  return row.id
}

const updateQuote = async (
  tx: TransactionWriter,
  id: string,
  header: Header,
  state: QuoteState,
): Promise<void> => {
  await tx.updateMany(quotesTable, { set: columnsOf(header, state), where: { id } })
  await replaceLines(tx, { documentId: id, documentType: 'quote' }, linesOf(state))
}

const contentOf = async (
  options: InvoicingOptions,
  ctx: Issuing,
  request: QuoteRequest,
  details: 'given' | 'resolved',
) => {
  const { content, header } = await prepare(options, lookupOf(ctx), request, details, 'quote')
  return { content: { ...content, validUntil: request.validUntil }, header }
}

export const createQuoteDraft = async (
  options: InvoicingOptions,
  ctx: Issuing,
  request: QuoteRequest & { readonly idempotencyKey: string },
) => {
  const { content, header } = await contentOf(options, ctx, request, 'given')
  const quoteId = await ctx.transaction(async (tx) => {
    const done = await replayed({ db: tx }, 'createQuoteDraft', request.idempotencyKey)
    if (done !== undefined) {
      return done
    }
    const quote = Quote.draft(content)
    const id = await insertQuote(tx, header, quote.state, ctx.now().toISOString())
    await tx.create(operationsTable, {
      command: 'createQuoteDraft',
      documentId: id,
      key: request.idempotencyKey,
    })
    return id
  })
  return await quoteView(ctx.db, quoteId)
}

export const updateQuoteDraft = async (
  options: InvoicingOptions,
  ctx: Issuing,
  request: QuoteRequest & { readonly quoteId: string },
) => {
  const { content, header } = await contentOf(options, ctx, request, 'given')
  await ctx.transaction(async (tx) => {
    const stored = await loadQuote(tx, request.quoteId)
    const quote = Quote.restore(stored.state)
    quote.revise(content)
    await updateQuote(tx, stored.id, header, quote.state)
  })
  return await quoteView(ctx.db, request.quoteId)
}

const transition = async (ctx: Issuing, quoteId: string, apply: (quote: Quote) => void) => {
  await ctx.transaction(async (tx) => {
    const stored = await loadQuote(tx, quoteId)
    const quote = Quote.restore(stored.state)
    apply(quote)
    await updateQuote(tx, quoteId, stored.header, quote.state)
  })
  return await quoteView(ctx.db, quoteId)
}

export const discardQuote = async (ctx: Issuing, { quoteId }: { readonly quoteId: string }) =>
  await transition(ctx, quoteId, (quote) => quote.discard())

export const cancelQuote = async (ctx: Issuing, { quoteId }: { readonly quoteId: string }) =>
  await transition(ctx, quoteId, (quote) => quote.cancel())

/** Le brouillon redevient une demande : les réglages du jour s'appliquent. */
const requestOf = async (db: DbReader, quoteId: string): Promise<QuoteRequest> => {
  const { header, state } = await loadQuote(db, quoteId)
  return {
    context: header.context ?? undefined,
    currency: state.currency,
    discount: state.discount,
    issuer: { details: header.issuerDetails ?? undefined, ref: header.issuer },
    lines: state.lines.map((line) => ({
      description: line.description,
      discount: line.discount,
      quantity: line.quantity,
      source: line.source,
      taxes: line.taxes.map(({ code }) => code),
      unitAmountMinor: line.unitAmountMinor,
    })),
    recipient: { details: header.recipientDetails ?? undefined, ref: header.recipient },
    taxes: state.taxes?.map(({ code }) => code),
    validUntil: state.validUntil,
  }
}

type IssueQuoteRequest = { readonly idempotencyKey: string } & (
  | { readonly quoteId: string }
  | QuoteRequest
)

export const issueQuote = async (
  options: InvoicingOptions,
  ctx: Issuing,
  request: IssueQuoteRequest,
) => {
  const key = request.idempotencyKey
  const before = await replayed(ctx, 'issueQuote', key)
  if (before !== undefined) {
    return await quoteView(ctx.db, before)
  }
  const draftId = 'quoteId' in request ? request.quoteId : undefined
  const read = 'quoteId' in request ? await requestOf(ctx.db, request.quoteId) : request
  const { content, header } = await contentOf(options, ctx, read, 'resolved')
  const now = ctx.now()
  const numbering = await numberingOf(options, header.issuer, now, 'quote')

  const quoteId = await ctx.transaction(async (tx) => {
    const done = await replayed({ db: tx }, 'issueQuote', key)
    if (done !== undefined) {
      return done
    }
    const stored = draftId === undefined ? undefined : await loadQuote(tx, draftId)
    const quote = stored ? Quote.restore(stored.state) : Quote.draft(content)
    if (stored) {
      quote.revise(content)
    }
    const number = formatNumber(numbering.format, await nextRank(tx, numbering.sequenceId))
    quote.issue({ at: now.toISOString(), number })
    let id = stored?.id
    if (id === undefined) {
      id = await insertQuote(tx, header, quote.state, now.toISOString())
    } else {
      await updateQuote(tx, id, header, quote.state)
    }
    await tx.create(operationsTable, { command: 'issueQuote', documentId: id, key })
    const { currency, totalMinor } = quote.state
    await freeze(tx, 'quote', id, {
      currency,
      discountMinor: quote.state.discountMinor,
      issuedAt: now.toISOString(),
      issuer: { details: header.issuerDetails, ref: header.issuer },
      lines: documentLines(quote.state.lines),
      netMinor: quote.state.netMinor,
      number,
      recipient: { details: header.recipientDetails, ref: header.recipient },
      state: 'open',
      taxes: taxesOf(quote.state.lines),
      totalMinor,
      validUntil: quote.state.validUntil,
    })
    await tx.publish(
      QuoteIssued,
      { currency, number, quoteId: id, recipient: header.recipient, totalMinor },
      { subject: `quote/${id}` },
    )
    return id
  })
  return await quoteView(ctx.db, quoteId)
}

export const convertQuote = async (
  options: InvoicingOptions,
  ctx: Issuing,
  request: {
    readonly dueOn?: string | undefined
    readonly idempotencyKey: string
    readonly quoteId: string
  },
) => {
  const { idempotencyKey: key, quoteId } = request
  const before = await replayed(ctx, 'convertQuote', key)
  if (before !== undefined) {
    return viewOf(await load(ctx.db, before))
  }
  const now = ctx.now()
  const { issuer } = await quoteRowOf(ctx.db, quoteId)
  const numbering = await numberingOf(options, issuer, now)
  const { day, month, year } = dayOf(now, options.timeZone ?? 'UTC')

  const invoiceId = await ctx.transaction(async (tx) => {
    const done = await replayed({ db: tx }, 'convertQuote', key)
    if (done !== undefined) {
      return done
    }
    const stored = await loadQuote(tx, quoteId)
    const quote = Quote.restore(stored.state)
    const { currency, discount, lines, taxes } = stored.state
    // Les taux sont ceux que le devis a gardés, pas ceux des réglages.
    const invoice = Invoice.draft({ currency, discount, lines, taxes })
    const number = formatNumber(numbering.format, await nextRank(tx, numbering.sequenceId))
    invoice.issue({ at: now.toISOString(), number })
    const header = { ...stored.header, dueOn: request.dueOn ?? null }
    requireComplete(options.required, {
      details: header.recipientDetails ?? {},
      ref: header.recipient,
    } as Party)
    const advances = await imputeAvailable(tx, invoice, header)
    const id = await insert(tx, header, invoice.state, now.toISOString())
    await allocate(tx, id, advances)
    quote.convert({ invoiceId: id, today: `${year}-${month}-${day}` })
    await updateQuote(tx, quoteId, stored.header, quote.state)
    await tx.create(operationsTable, { command: 'convertQuote', documentId: id, key })
    await announce(tx, invoice, { header, id }, now.toISOString())
    await tx.publish(
      QuoteConverted,
      {
        currency,
        invoiceId: id,
        number: quote.state.number ?? '',
        quoteId,
        recipient: header.recipient,
        totalMinor: quote.state.totalMinor,
      },
      { subject: `quote/${quoteId}` },
    )
    return id
  })
  return viewOf(await load(ctx.db, invoiceId))
}
