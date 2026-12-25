/** Les commandes de la facture : charger, demander à l'agrégat, enregistrer, publier. */

import type { Context, Ref, TransactionWriter } from '../../../../core/index.js'
import { BillingError } from '../../../../core/index.js'
import {
  InvoiceIssued,
  InvoiceReplaced,
  InvoiceSettled,
  InvoiceVoided,
} from '../../contract/index.js'
import { operationsTable, sequencesTable } from '../../contract/tables.js'
import { freezeInvoice } from '../documents/freeze.js'
import type { Discount } from '../domain/calculation.js'
import type { InvoiceContent, InvoiceState } from '../domain/invoice.js'
import { Invoice } from '../domain/invoice.js'
import { dayOf, formatNumber } from '../domain/numbering.js'
import type {
  DocumentType,
  InvoicingOptions,
  Issuing,
  Lookup,
  Numbering,
  Party,
  PartyInput,
} from '../settings.js'
import {
  lookupOf,
  requireComplete,
  resolveIssuer,
  resolveNumbering,
  resolveRecipient,
  resolveRules,
} from '../settings.js'
import type { Header, StoredInvoice } from '../store.js'
import { insert, load, rowOf, update } from '../store.js'
import { viewOf } from '../view.js'
import { allocate, imputeAvailable, release } from './impute.js'

export interface DocumentRequest {
  readonly context?: Ref | undefined
  readonly currency?: string | undefined
  readonly discount?: Discount | undefined
  readonly dueOn?: string | undefined
  readonly issuer?: PartyInput | undefined
  readonly lines: readonly {
    readonly description: string
    readonly discount?: Discount | undefined
    readonly quantity: number
    readonly source?: Ref | undefined
    readonly taxes?: readonly string[] | undefined
    readonly unitAmountMinor: number
  }[]
  readonly recipient: { readonly details?: Party['details'] | undefined; readonly ref: Ref }
  readonly taxes?: readonly string[] | undefined
}

export interface Prepared {
  readonly content: InvoiceContent
  readonly header: Header
}

/** Tout ce que les réglages disent d'un document, lu avant la transaction. */
export const prepare = async (
  options: InvoicingOptions,
  lookup: Lookup,
  request: DocumentRequest,
  details: 'given' | 'resolved',
  documentType: DocumentType = 'invoice',
): Promise<Prepared> => {
  // Un brouillon ne garde que les détails donnés : les autres sont pris à l'émission.
  const issuer =
    details === 'given' && request.issuer?.ref && !request.issuer.details
      ? { details: undefined, ref: request.issuer.ref }
      : await resolveIssuer(options, request.issuer, documentType)
  const recipient =
    details === 'given' ? request.recipient : await resolveRecipient(request.recipient, lookup)
  if (details === 'resolved' && documentType === 'invoice') {
    requireComplete(options.required, {
      details: recipient.details ?? {},
      ref: recipient.ref,
    } as Party)
  }
  const rules = await resolveRules(
    options,
    { documentType, issuer: issuer.ref, recipient: recipient.ref },
    request,
  )
  return {
    content: {
      currency: rules.currency,
      discount: request.discount,
      lines: request.lines.map((line, index) => ({
        description: line.description,
        discount: line.discount,
        quantity: line.quantity,
        source: line.source,
        taxes: rules.taxes.lines[index] ?? [],
        unitAmountMinor: line.unitAmountMinor,
      })),
      taxes: rules.taxes.document,
    },
    header: {
      context: request.context ?? null,
      dueOn: request.dueOn ?? null,
      issuer: issuer.ref,
      issuerDetails:
        request.issuer?.details ?? (details === 'given' ? null : (issuer.details ?? null)),
      recipient: recipient.ref,
      recipientDetails: recipient.details ?? null,
    },
  }
}

/** La même clé rend le premier résultat ; pour une autre commande, elle est refusée. */
export const replayed = async (
  ctx: Pick<Context, 'db'>,
  command: string,
  key: string,
): Promise<string | undefined> => {
  const done = await ctx.db.find(operationsTable, { key })
  if (done && done.command !== command) {
    throw new BillingError('IDEMPOTENCY_CONFLICT', `${key} was used by ${done.command}`)
  }
  return done?.documentId
}

/** Dans la transaction : le tour du plugin garantit un rang sans trou ni doublon. */
export const nextRank = async (tx: TransactionWriter, sequenceId: string): Promise<number> => {
  const sequence = await tx.find(sequencesTable, { sequenceId })
  if (!sequence) {
    await tx.create(sequencesTable, { last: 1, sequenceId })
    return 1
  }
  const last = sequence.last + 1
  await tx.updateMany(sequencesTable, { set: { last }, where: { id: sequence.id } })
  return last
}

export const announce = async (
  tx: TransactionWriter,
  invoice: Invoice,
  { header, id }: Pick<StoredInvoice, 'header' | 'id'>,
  at: string,
): Promise<void> => {
  await freezeInvoice(tx, invoice.state, { header, id }, at)
  const { currency, dueMinor, number = '', totalMinor } = invoice.state
  const data = {
    ...(header.context ? { context: header.context } : {}),
    currency,
    dueMinor,
    invoiceId: id,
    number,
    recipient: header.recipient,
    totalMinor,
  }
  const facts = invoice.pullFacts()
  const about = { subject: `invoice/${id}` }
  if (facts.includes('issued')) {
    await tx.publish(InvoiceIssued, data, about)
  }
  if (facts.includes('settled')) {
    await tx.publish(InvoiceSettled, data, about)
  }
  if (facts.includes('voided')) {
    await tx.publish(InvoiceVoided, data, about)
  }
  const { replacedById } = invoice.state
  if (facts.includes('replaced') && replacedById !== undefined) {
    await tx.publish(InvoiceReplaced, { ...data, replacedById }, about)
  }
}

export const numberingOf = async (
  options: InvoicingOptions,
  issuer: Ref,
  now: Date,
  documentType: DocumentType = 'invoice',
): Promise<Numbering> =>
  await resolveNumbering(options, {
    ...dayOf(now, options.timeZone ?? 'UTC'),
    documentType,
    issuer,
  })

export const createDraft = async (
  options: InvoicingOptions,
  ctx: Issuing,
  request: DocumentRequest & { readonly idempotencyKey: string },
) => {
  const prepared = await prepare(options, lookupOf(ctx), request, 'given')
  const invoiceId = await ctx.transaction(async (tx) => {
    const done = await replayed({ db: tx }, 'createDraft', request.idempotencyKey)
    if (done !== undefined) {
      return done
    }
    const invoice = Invoice.draft(prepared.content)
    const id = await insert(tx, prepared.header, invoice.state, ctx.now().toISOString())
    await tx.create(operationsTable, {
      command: 'createDraft',
      documentId: id,
      key: request.idempotencyKey,
    })
    return id
  })
  return viewOf(await load(ctx.db, invoiceId))
}

export const updateDraft = async (
  options: InvoicingOptions,
  ctx: Issuing,
  request: DocumentRequest & { readonly invoiceId: string },
) => {
  const prepared = await prepare(options, lookupOf(ctx), request, 'given')
  await ctx.transaction(async (tx) => {
    const stored = await load(tx, request.invoiceId)
    const invoice = Invoice.restore(stored.state)
    invoice.revise(prepared.content)
    await update(tx, { header: prepared.header, id: stored.id, state: invoice.state })
  })
  return viewOf(await load(ctx.db, request.invoiceId))
}

export const discardDraft = async (ctx: Issuing, { invoiceId }: { readonly invoiceId: string }) => {
  await ctx.transaction(async (tx) => {
    const stored = await load(tx, invoiceId)
    const invoice = Invoice.restore(stored.state)
    invoice.discard()
    await update(tx, { ...stored, state: invoice.state })
  })
  return viewOf(await load(ctx.db, invoiceId))
}

const codesOf = (state: InvoiceState) => (taxes: readonly { readonly code: string }[]) =>
  state.lines.length === 0 ? undefined : taxes.map(({ code }) => code)

/** Le brouillon redevient une demande : les réglages du jour s'appliquent. */
const requestOf = ({ header, state }: StoredInvoice): DocumentRequest => ({
  context: header.context ?? undefined,
  currency: state.currency,
  discount: state.discount,
  dueOn: header.dueOn ?? undefined,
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
  taxes: codesOf(state)(state.taxes ?? []),
})

type IssueRequest = { readonly idempotencyKey: string } & (
  | { readonly invoiceId: string }
  | DocumentRequest
)

export const issue = async (options: InvoicingOptions, ctx: Issuing, request: IssueRequest) => {
  const key = request.idempotencyKey
  const before = await replayed(ctx, 'issue', key)
  if (before !== undefined) {
    return viewOf(await load(ctx.db, before))
  }
  const draftId = 'invoiceId' in request ? request.invoiceId : undefined
  // Un brouillon changé entre-temps est relu dans la transaction.
  const read = 'invoiceId' in request ? requestOf(await load(ctx.db, request.invoiceId)) : request
  const prepared = await prepare(options, lookupOf(ctx), read, 'resolved')
  const now = ctx.now()
  const numbering = await numberingOf(options, prepared.header.issuer, now)

  const invoiceId = await ctx.transaction(async (tx) => {
    const done = await replayed({ db: tx }, 'issue', key)
    if (done !== undefined) {
      return done
    }
    const stored = draftId === undefined ? undefined : await load(tx, draftId)
    const invoice = stored ? Invoice.restore(stored.state) : Invoice.draft(prepared.content)
    if (stored) {
      invoice.revise(prepared.content)
    }
    const rank = await nextRank(tx, numbering.sequenceId)
    invoice.issue({ at: now.toISOString(), number: formatNumber(numbering.format, rank) })
    const advances = await imputeAvailable(tx, invoice, prepared.header)
    let id = stored?.id
    if (id === undefined) {
      id = await insert(tx, prepared.header, invoice.state, now.toISOString())
    } else {
      await update(tx, { header: prepared.header, id, state: invoice.state })
    }
    await allocate(tx, id, advances)
    await tx.create(operationsTable, { command: 'issue', documentId: id, key })
    await announce(tx, invoice, { header: prepared.header, id }, now.toISOString())
    return id
  })
  return viewOf(await load(ctx.db, invoiceId))
}

/** Tout l'argent de la facture redevient disponible. */
const detach = async (tx: TransactionWriter, invoice: Invoice, invoiceId: string) => {
  const { paidMinor } = invoice.state
  if (paidMinor > 0) {
    invoice.release(paidMinor)
    await release(tx, invoiceId, paidMinor)
  }
}

export const voidInvoice = async (
  ctx: Issuing,
  {
    invoiceId,
    releaseMoney,
  }: { readonly invoiceId: string; readonly releaseMoney?: boolean | undefined },
) => {
  await ctx.transaction(async (tx) => {
    const stored = await load(tx, invoiceId)
    const invoice = Invoice.restore(stored.state)
    if (releaseMoney) {
      await detach(tx, invoice, invoiceId)
    }
    invoice.void()
    await update(tx, { ...stored, state: invoice.state })
    await announce(tx, invoice, stored, ctx.now().toISOString())
  })
  return viewOf(await load(ctx.db, invoiceId))
}

export const replace = async (
  options: InvoicingOptions,
  ctx: Issuing,
  request: DocumentRequest & {
    readonly idempotencyKey: string
    readonly invoiceId: string
    readonly releaseMoney?: boolean | undefined
  },
) => {
  const key = request.idempotencyKey
  const before = await replayed(ctx, 'replace', key)
  if (before !== undefined) {
    return viewOf(await load(ctx.db, before))
  }
  const prepared = await prepare(options, lookupOf(ctx), request, 'resolved')
  const now = ctx.now()
  const numbering = await numberingOf(options, prepared.header.issuer, now)

  const nextId = await ctx.transaction(async (tx) => {
    const done = await replayed({ db: tx }, 'replace', key)
    if (done !== undefined) {
      return done
    }
    const stored = await load(tx, request.invoiceId)
    const old = Invoice.restore(stored.state)
    if (request.releaseMoney) {
      // Avant d'imputer : la nouvelle facture reprend cet argent.
      await detach(tx, old, request.invoiceId)
    }
    const next = Invoice.draft(prepared.content)
    const rank = await nextRank(tx, numbering.sequenceId)
    next.issue({ at: now.toISOString(), number: formatNumber(numbering.format, rank) })
    const advances = await imputeAvailable(tx, next, prepared.header)
    const id = await insert(tx, prepared.header, next.state, now.toISOString())
    await allocate(tx, id, advances)
    old.replaceBy(id)
    await update(tx, { ...stored, state: old.state })
    await tx.create(operationsTable, { command: 'replace', documentId: id, key })
    await announce(tx, old, stored, now.toISOString())
    await announce(tx, next, { header: prepared.header, id }, now.toISOString())
    return id
  })
  return viewOf(await load(ctx.db, nextId))
}

export const concernedBy = async (ctx: Pick<Context, 'db'>, invoiceId: string) => {
  const row = await rowOf(ctx.db, invoiceId).catch((error: unknown) => {
    if (error instanceof BillingError && error.code === 'INVOICE_NOT_FOUND') {
      return
    }
    throw error
  })
  return row
    ? [
        { as: 'recipient', ref: row.recipient },
        { as: 'issuer', ref: row.issuer },
      ]
    : null
}
