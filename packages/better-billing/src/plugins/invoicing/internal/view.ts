import type { Line } from './domain/calculation.js'
import type { InvoiceRow, StoredInvoice } from './store.js'

export const summaryOf = (row: InvoiceRow) => ({
  context: row.context,
  creditedMinor: row.creditedMinor,
  currency: row.currency,
  debitedMinor: row.debitedMinor,
  discount: row.discount,
  discountMinor: row.discountMinor,
  dueMinor: row.dueMinor,
  dueOn: row.dueOn,
  grossMinor: row.grossMinor,
  invoiceId: row.id,
  issuedAt: row.issuedAt,
  issuer: { details: row.issuerDetails, ref: row.issuer },
  netMinor: row.netMinor,
  number: row.number,
  overpaidMinor: row.overpaidMinor,
  paidMinor: row.paidMinor,
  recipient: { details: row.recipientDetails, ref: row.recipient },
  replacedById: row.replacedById,
  status: row.status,
  taxMinor: row.taxMinor,
  totalMinor: row.totalMinor,
})

export const lineOf = <Read extends Line>({
  appliedTaxes,
  taxes: _definitions,
  discount,
  source,
  ...line
}: Read) => ({
  ...line,
  discount: discount ?? null,
  source: source ?? null,
  taxes: [...appliedTaxes],
})

export const viewOf = ({ header, id, state }: StoredInvoice) => ({
  context: header.context,
  creditedMinor: state.creditedMinor,
  currency: state.currency,
  debitedMinor: state.debitedMinor,
  discount: state.discount ?? null,
  discountMinor: state.discountMinor,
  dueMinor: state.dueMinor,
  dueOn: header.dueOn,
  grossMinor: state.grossMinor,
  invoiceId: id,
  issuedAt: state.issuedAt ?? null,
  issuer: { details: header.issuerDetails, ref: header.issuer },
  lines: state.lines.map(lineOf),
  netMinor: state.netMinor,
  number: state.number ?? null,
  overpaidMinor: state.overpaidMinor,
  paidMinor: state.paidMinor,
  recipient: { details: header.recipientDetails, ref: header.recipient },
  replacedById: state.replacedById ?? null,
  status: state.status,
  taxMinor: state.taxMinor,
  totalMinor: state.totalMinor,
})
