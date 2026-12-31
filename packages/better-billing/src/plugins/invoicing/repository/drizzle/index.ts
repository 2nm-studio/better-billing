import { and, asc, count, eq, sum } from 'drizzle-orm'
import type {} from '../../../../adapters/drizzle.js'
import { invoicingRepository } from '../../contract/index.js'

export const drizzleInvoicing = invoicingRepository.drizzle(({ db, tables, columns }) => ({
  openBalances: async ({ currency, limit, offset, recipient }) => {
    const invoice = columns.invoices
    const rows = await db
      .select({
        currency: invoice.currency,
        dueMinor: sum(invoice.dueMinor),
        id: invoice.recipientId,
        invoices: count(),
        type: invoice.recipientType,
      })
      .from(tables.invoices)
      .where(
        and(
          eq(invoice.status, 'open'),
          currency ? eq(invoice.currency, currency) : undefined,
          recipient ? eq(invoice.recipientType, recipient.type) : undefined,
          recipient ? eq(invoice.recipientId, recipient.id) : undefined,
        ),
      )
      .groupBy(invoice.recipientType, invoice.recipientId, invoice.currency)
      .orderBy(asc(invoice.recipientType), asc(invoice.recipientId), asc(invoice.currency))
      .limit(limit)
      .offset(offset ?? 0)
    return rows.map((row) => ({
      currency: String(row.currency),
      dueMinor: Number(row.dueMinor),
      invoices: Number(row.invoices),
      recipient: { id: String(row.id), type: String(row.type) },
    }))
  },
}))
