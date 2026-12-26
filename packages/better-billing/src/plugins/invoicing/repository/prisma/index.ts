import { invoicingRepository } from '../../contract/index.js'

type Row = Readonly<Record<string, unknown>>

interface Group {
  readonly _count: number
  readonly _sum: Row
  readonly [column: string]: unknown
}

interface Model {
  readonly groupBy: (query: {
    readonly _count: true
    readonly _sum: Readonly<Record<string, true>>
    readonly by: string[]
    readonly orderBy: readonly Readonly<Record<string, 'asc'>>[]
    readonly skip: number
    readonly take: number
    readonly where: Readonly<Record<string, string>>
  }) => PromiseLike<readonly Group[]>
}

/** Ce que ce code demande au client Prisma : aucun client généré n'est nécessaire ici. */
export type InvoicingClient = Readonly<Record<string, Model>>

export const prismaInvoicing = invoicingRepository.prisma<InvoicingClient>(
  ({ columns, db, models }) => ({
    openBalances: async ({ currency, limit, offset, recipient }) => {
      // L'application peut avoir renommé la table et ses colonnes.
      const named = (field: string): string => columns.invoices[field] ?? field
      const by = [named('recipientType'), named('recipientId'), named('currency')]
      const model = db[models.invoices] as Model
      const groups = await model.groupBy({
        _count: true,
        _sum: { [named('dueMinor')]: true },
        by,
        orderBy: by.map((column) => ({ [column]: 'asc' as const })),
        skip: offset ?? 0,
        take: limit,
        where: {
          [named('status')]: 'open',
          ...(currency ? { [named('currency')]: currency } : {}),
          ...(recipient
            ? { [named('recipientId')]: recipient.id, [named('recipientType')]: recipient.type }
            : {}),
        },
      })
      return groups.map((group) => ({
        currency: String(group[named('currency')]),
        dueMinor: Number(group._sum[named('dueMinor')] ?? 0),
        invoices: group._count,
        recipient: {
          id: String(group[named('recipientId')]),
          type: String(group[named('recipientType')]),
        },
      }))
    },
  }),
)
