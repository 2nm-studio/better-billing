/** Dans la transaction du fait : le contenu figé et son empreinte. */
import type { TransactionWriter } from '../../../../core/index.js'
import type { DocumentContent, DocumentKind, DocumentState } from '../../contract/documents.js'
import { documentsTable } from '../../contract/tables.js'
import type { AppliedTax } from '../domain/calculation.js'
import type { InvoiceState } from '../domain/invoice.js'
import type { Header } from '../store.js'
import { hashOfContent } from './hash.js'

interface Priced {
  readonly appliedTaxes: readonly AppliedTax[]
  readonly description: string
  readonly discountMinor: number
  readonly grossMinor: number
  readonly quantity: number
  readonly unitAmountMinor: number
}

export const linesOf = (lines: readonly Priced[]) =>
  lines.map(({ description, discountMinor, grossMinor, quantity, unitAmountMinor }) => ({
    amountMinor: grossMinor - discountMinor,
    description,
    discountMinor,
    quantity,
    unitAmountMinor,
  }))

export const taxesOf = (lines: readonly Priced[]): DocumentContent['taxes'] => {
  const sums = new Map<string, { amountMinor: number; label: string; rateBp: number }>()
  for (const { amountMinor, code, label, rateBp } of lines.flatMap((line) => line.appliedTaxes)) {
    const sum = sums.get(code)
    sums.set(code, { amountMinor: amountMinor + (sum?.amountMinor ?? 0), label, rateBp })
  }
  return [...sums.values()]
}

/** Une version de plus seulement si l'état montré a changé. */
export const freeze = async (
  tx: TransactionWriter,
  documentType: DocumentKind,
  documentId: string,
  content: DocumentContent,
): Promise<void> => {
  const [last] = await tx.list(documentsTable, {
    limit: 1,
    sortBy: { direction: 'desc', field: 'version' },
    where: { documentId, documentType },
  })
  if (last?.state === content.state) {
    return
  }
  const plain: Record<string, unknown> & DocumentContent = JSON.parse(JSON.stringify(content))
  await tx.create(documentsTable, {
    content: plain,
    contentHash: await hashOfContent(plain),
    documentId,
    documentType,
    state: content.state,
    version: (last?.version ?? 0) + 1,
  })
}

const STATES: Partial<Record<InvoiceState['status'], DocumentState>> = {
  open: 'open',
  settled: 'paid',
  void: 'voided',
}

export const freezeInvoice = async (
  tx: TransactionWriter,
  state: InvoiceState,
  { header, id }: { readonly header: Header; readonly id: string },
  at: string,
): Promise<void> => {
  const shown = STATES[state.status]
  if (!shown) {
    return
  }
  await freeze(tx, 'invoice', id, {
    currency: state.currency,
    discountMinor: state.discountMinor,
    dueOn: header.dueOn,
    issuedAt: state.issuedAt ?? at,
    issuer: { details: header.issuerDetails, ref: header.issuer },
    lines: linesOf(state.lines),
    netMinor: state.netMinor,
    number: state.number ?? '',
    ...(shown === 'paid' ? { paidAt: at } : {}),
    recipient: { details: header.recipientDetails, ref: header.recipient },
    state: shown,
    taxes: taxesOf(state.lines),
    totalMinor: state.totalMinor,
    ...(shown === 'voided' ? { voidedAt: at } : {}),
  })
}
