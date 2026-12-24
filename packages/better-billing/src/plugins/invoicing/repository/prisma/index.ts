import { invoicingRepository } from '../../contract/index.js'

interface Group {
  readonly _count: number
  readonly _sum: { readonly dueMinor: bigint | number | null }
  readonly currency: string
  readonly recipientId: string
  readonly recipientType: string
}

/** Ce que ce code demande au client Prisma : aucun client généré n'est nécessaire ici. */
export interface InvoicingClient {
  readonly billing_invoices: {
    readonly groupBy: (query: {
      readonly _count: true
      readonly _sum: { readonly dueMinor: true }
      readonly by: ['recipientType', 'recipientId', 'currency']
      readonly orderBy: readonly [
        { readonly recipientType: 'asc' },
        { readonly recipientId: 'asc' },
        { readonly currency: 'asc' },
      ]
      readonly skip: number
      readonly take: number
      readonly where: {
        readonly currency?: string
        readonly recipientId?: string
        readonly recipientType?: string
        readonly status: 'open'
      }
    }) => PromiseLike<readonly Group[]>
  }
}

export const prismaInvoicing = invoicingRepository.prisma<InvoicingClient>(({ db }) => ({
  openBalances: async ({ currency, limit, offset, recipient }) => {
    const groups = await db.billing_invoices.groupBy({
      _count: true,
      _sum: { dueMinor: true },
      by: ['recipientType', 'recipientId', 'currency'],
      orderBy: [{ recipientType: 'asc' }, { recipientId: 'asc' }, { currency: 'asc' }],
      skip: offset ?? 0,
      take: limit,
      where: {
        status: 'open',
        ...(currency ? { currency } : {}),
        ...(recipient ? { recipientId: recipient.id, recipientType: recipient.type } : {}),
      },
    })
    return groups.map((group) => ({
      currency: group.currency,
      dueMinor: Number(group._sum.dueMinor ?? 0),
      invoices: group._count,
      recipient: { id: group.recipientId, type: group.recipientType },
    }))
  },
}))
