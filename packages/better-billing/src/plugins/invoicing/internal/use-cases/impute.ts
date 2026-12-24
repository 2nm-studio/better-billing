/** À l'émission, la facture prend ce qui attend pour le même destinataire, dossier et devise. */
import type { TransactionWriter } from '../../../../core/index.js'
import { allocationsTable, settlementsTable } from '../../contract/tables.js'
import type { Invoice } from '../domain/invoice.js'
import { Settlement } from '../domain/settlement.js'
import type { Header } from '../store.js'

const MAX_WAITING = 100

export interface Imputation {
  readonly amountMinor: number
  readonly availableMinor: number
  readonly settlementId: string
}

/** Le montant pris est décidé avant d'écrire la facture, qui n'a pas encore d'identifiant. */
export const imputeAvailable = async (
  tx: TransactionWriter,
  invoice: Invoice,
  header: Header,
): Promise<readonly Imputation[]> => {
  const waiting = await tx.list(settlementsTable, {
    limit: MAX_WAITING,
    sortBy: { direction: 'asc', field: 'receivedAt' },
    where: {
      availableMinor: { gt: 0 },
      context: header.context,
      currency: invoice.state.currency,
      recipient: header.recipient,
    },
  })
  return waiting.flatMap((row) => {
    const settlement = Settlement.restore(row)
    const amountMinor = settlement.imputeTo(invoice)
    return amountMinor > 0
      ? [{ amountMinor, availableMinor: settlement.availableMinor, settlementId: row.id }]
      : []
  })
}

export const allocate = async (
  tx: TransactionWriter,
  invoiceId: string,
  [first, ...rest]: readonly Imputation[],
): Promise<void> => {
  if (!first) {
    return
  }
  const { amountMinor, availableMinor, settlementId } = first
  await tx.create(allocationsTable, { amountMinor, invoiceId, settlementId })
  await tx.updateMany(settlementsTable, { set: { availableMinor }, where: { id: settlementId } })
  await allocate(tx, invoiceId, rest)
}
