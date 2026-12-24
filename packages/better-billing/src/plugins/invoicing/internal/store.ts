/** Entre les lignes et l'agrégat : une facture se lit et s'écrit d'un bloc. */
import type { DbReader, Ref, Row, TransactionWriter } from '../../../core/index.js'
import { BillingError } from '../../../core/index.js'
import { MAX_LINES } from '../contract/schemas.js'
import { invoicesTable, linesTable, taxesTable } from '../contract/tables.js'
import type { AppliedTax, Line, Tax } from './domain/calculation.js'
import type { InvoiceState } from './domain/invoice.js'
import type { DocumentType, PartyDetails } from './settings.js'

const MAX_TAX_ROWS = MAX_LINES * 10

/** Ce que la facture ne calcule pas : les parties et le dossier. */
export interface Header {
  readonly context: Ref | null
  readonly dueOn: string | null
  readonly issuer: Ref
  readonly issuerDetails: PartyDetails | null
  readonly recipient: Ref
  readonly recipientDetails: PartyDetails | null
}

export interface StoredInvoice {
  readonly header: Header
  readonly id: string
  readonly state: InvoiceState
}

export type InvoiceRow = Row<typeof invoicesTable.fields>

const headerOf = (row: InvoiceRow): Header => ({
  context: row.context,
  dueOn: row.dueOn,
  issuer: row.issuer,
  issuerDetails: row.issuerDetails,
  recipient: row.recipient,
  recipientDetails: row.recipientDetails,
})

const columnsOf = (state: InvoiceState) => ({
  creditedMinor: state.creditedMinor,
  currency: state.currency,
  debitedMinor: state.debitedMinor,
  discount: state.discount ?? null,
  discountMinor: state.discountMinor,
  dueMinor: state.dueMinor,
  grossMinor: state.grossMinor,
  issuedAt: state.issuedAt ?? null,
  netMinor: state.netMinor,
  number: state.number ?? null,
  overpaidMinor: state.overpaidMinor,
  paidMinor: state.paidMinor,
  replacedById: state.replacedById ?? null,
  status: state.status,
  taxMinor: state.taxMinor,
  totalMinor: state.totalMinor,
})

export const rowOf = async (db: DbReader, invoiceId: string): Promise<InvoiceRow> => {
  const row = await db.find(invoicesTable, { id: invoiceId })
  if (!row) {
    throw new BillingError('INVOICE_NOT_FOUND', invoiceId)
  }
  return row
}

/** Les lignes d'un document avec leurs taxes, quel que soit le document. */
export const loadLines = async (db: DbReader, documentId: string) => {
  const where = { documentId }
  const lines = await db.list(linesTable, {
    limit: MAX_LINES,
    sortBy: { direction: 'asc', field: 'position' },
    where,
  })
  const taxes = await db.list(taxesTable, {
    limit: MAX_TAX_ROWS,
    sortBy: { direction: 'asc', field: 'position' },
    where,
  })
  const applied = (lineId: string): readonly AppliedTax[] =>
    taxes
      .filter((tax) => tax.lineId === lineId)
      .map(({ amountMinor, baseMinor, code, label, rateBp, scope }) => ({
        amountMinor,
        baseMinor,
        code,
        label,
        rateBp,
        scope,
      }))
  const definitions = (list: readonly AppliedTax[], scope: AppliedTax['scope']): readonly Tax[] =>
    list
      .filter((tax) => tax.scope === scope)
      .map(({ code, label, rateBp }) => ({ code, label, rateBp }))
  const [first] = lines
  return {
    documentTaxes: first ? definitions(applied(first.id), 'document') : [],
    lines: lines.map((line) => {
      const appliedTaxes = applied(line.id)
      return {
        appliedTaxes,
        description: line.description,
        discount: line.discount ?? undefined,
        discountMinor: line.discountMinor,
        dueMinor: line.dueMinor,
        grossMinor: line.grossMinor,
        netMinor: line.netMinor,
        quantity: line.quantity,
        sharedDiscountMinor: line.sharedDiscountMinor,
        source: line.source ?? undefined,
        taxes: definitions(appliedTaxes, 'line'),
        taxMinor: line.taxMinor,
        totalMinor: line.totalMinor,
        unitAmountMinor: line.unitAmountMinor,
      }
    }),
  }
}

export const load = async (db: DbReader, invoiceId: string): Promise<StoredInvoice> => {
  const row = await rowOf(db, invoiceId)
  const { documentTaxes, lines } = await loadLines(db, invoiceId)

  const state: InvoiceState = {
    creditedMinor: row.creditedMinor,
    currency: row.currency,
    debitedMinor: row.debitedMinor,
    discount: row.discount ?? undefined,
    discountMinor: row.discountMinor,
    dueMinor: row.dueMinor,
    grossMinor: row.grossMinor,
    issuedAt: row.issuedAt ?? undefined,
    lines,
    netMinor: row.netMinor,
    number: row.number ?? undefined,
    overpaidMinor: row.overpaidMinor,
    paidMinor: row.paidMinor,
    replacedById: row.replacedById ?? undefined,
    status: row.status,
    taxes: documentTaxes,
    taxMinor: row.taxMinor,
    totalMinor: row.totalMinor,
  }
  return { header: headerOf(row), id: invoiceId, state }
}

/** Les lignes d'un document et leurs taxes, quel que soit le document. */
export const insertLines = async (
  tx: TransactionWriter,
  {
    documentId,
    documentType,
  }: { readonly documentId: string; readonly documentType: DocumentType },
  lines: readonly (Line & { readonly dueMinor: number })[],
): Promise<void> => {
  const created = await tx.createMany(
    linesTable,
    lines.map((line, position) => ({
      description: line.description,
      discount: line.discount ?? null,
      discountMinor: line.discountMinor,
      documentId,
      documentType,
      dueMinor: line.dueMinor,
      grossMinor: line.grossMinor,
      netMinor: line.netMinor,
      position,
      quantity: line.quantity,
      sharedDiscountMinor: line.sharedDiscountMinor,
      source: line.source ?? null,
      taxMinor: line.taxMinor,
      totalMinor: line.totalMinor,
      unitAmountMinor: line.unitAmountMinor,
    })),
  )
  await tx.createMany(
    taxesTable,
    lines.flatMap((line, index) =>
      line.appliedTaxes.map((tax, position) => ({
        ...tax,
        documentId,
        documentType,
        lineId: created[index]?.id ?? '',
        position,
      })),
    ),
  )
}

export const insert = async (
  tx: TransactionWriter,
  header: Header,
  state: InvoiceState,
  createdAt: string,
): Promise<string> => {
  const row = await tx.create(invoicesTable, { ...header, ...columnsOf(state), createdAt })
  await insertLines(tx, { documentId: row.id, documentType: 'invoice' }, state.lines)
  return row.id
}

export const replaceLines = async (
  tx: TransactionWriter,
  document: Parameters<typeof insertLines>[1],
  lines: Parameters<typeof insertLines>[2],
): Promise<void> => {
  await tx.deleteMany(taxesTable, { documentId: document.documentId })
  await tx.deleteMany(linesTable, { documentId: document.documentId })
  await insertLines(tx, document, lines)
}

/** Les lignes sont réécrites : un brouillon change, et le reste à payer de chacune aussi. */
export const update = async (
  tx: TransactionWriter,
  { header, id, state }: StoredInvoice,
): Promise<void> => {
  await tx.updateMany(invoicesTable, { set: { ...header, ...columnsOf(state) }, where: { id } })
  await replaceLines(tx, { documentId: id, documentType: 'invoice' }, state.lines)
}
