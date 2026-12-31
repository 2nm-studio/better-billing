// Les plugins témoins écrits dans le playground : `bills` montre l'autorisation, `debts` son
// repository, `renewals` les types de champs. `notes` et `digest` sont des paquets à part.
import type { QueryContext, RepositorySettings } from '@2nm-studio/better-billing'
import { contract, definePlugin, field } from '@2nm-studio/better-billing'
import type {} from '@2nm-studio/better-billing/adapters/drizzle'
import type { StepContext } from '@2nm-studio/better-billing/workflows'
import { defineWorkflow, when } from '@2nm-studio/better-billing/workflows'
import { desc, eq, sum } from 'drizzle-orm'
import { z } from 'zod'

/** Pour le parcours : la page fait tomber l'écouteur de `digest` en panne. */
export const outages = new Set<string>()

/** Ce que la tâche de relance a constaté, passe après passe. */
export const chased: string[] = []

const billsApi = contract('bills', 1)
const nothing = z.object({})
const oneBill = z.object({ billId: z.string() })

const issueBill = billsApi.command('issue', {
  title: 'Émettre une facture',
  input: nothing,
  output: z.string(),
})
const getBill = billsApi.query('get', {
  title: 'Lire une facture',
  input: oneBill,
  output: z.string(),
})
const voidBill = billsApi.command('void', {
  title: 'Annuler une facture',
  input: oneBill,
  output: z.string(),
})
const BillVoided = billsApi.event('BillVoided', {
  title: 'Facture annulée',
  data: oneBill,
  type: 'playground.bill.voided',
  version: 1,
})

const demoBills = billsApi.table('demo_bills', {
  id: field.id(),
  recipientId: field.string(),
  status: field.enum(['open', 'voided']),
})

/** La facture visée, telle que les politiques la lisent. */
const billOf = async (ctx: QueryContext, billId: string) =>
  await ctx.db.find(demoBills, { id: billId })

export const bills = () =>
  definePlugin(billsApi.define([issueBill, getBill, voidBill, BillVoided]), {
    tasks: {
      chaseOpen: {
        cron: '0 1 * * *',
        timeZone: 'Africa/Douala',
        handler: async (ctx) => {
          const open = await ctx.db.count(demoBills, { status: 'open' })
          chased.push(`Passe ${chased.length + 1} : ${open} facture(s) à relancer.`)
        },
      },
    },
    commands: {
      // Sans règle d'accès : seule l'application peut émettre.
      issue: {
        handler: async (ctx) => {
          const bill = await ctx.transaction(
            async (tx) =>
              (await tx.find(demoBills, { recipientId: 'awa' })) ??
              (await tx.create(demoBills, { recipientId: 'awa', status: 'open' })),
          )
          return bill.id
        },
      },
      void: {
        http: { method: 'DELETE', path: ':billId' },
        access: {
          action: 'bills.void',
          resource: async (ctx, { billId }) => await billOf(ctx, billId),
        },
        handler: async (ctx, { billId }) =>
          await ctx.transaction(async (tx) => {
            const changed = await tx.updateMany(demoBills, {
              set: { status: 'voided' },
              where: { id: billId, status: 'open' },
            })
            if (changed === 0) {
              return 'déjà annulée'
            }
            await tx.publish(BillVoided, { billId }, { subject: `bill/${billId}` })
            return 'annulée'
          }),
      },
    },
    queries: {
      get: {
        http: { path: ':billId' },
        access: {
          action: 'bills.read',
          resource: async (ctx, { billId }) => await billOf(ctx, billId),
        },
        handler: async (ctx, { billId }) => {
          const bill = await ctx.db.find(demoBills, { id: billId })
          return bill?.status === 'voided' ? 'annulée' : 'ouverte'
        },
      },
    },
    tables: [demoBills],
  })

const debtsApi = contract('debts', 1)
const debtLines = debtsApi.table('demo_debts', {
  id: field.id(),
  amount: field.integer(),
  client: field.string(),
  reference: field.string(),
  status: field.enum(['open', 'paid']),
})
const totals = z.array(z.object({ client: z.string(), total: z.number().int() }))

/** L'interface : ce que `ctx.db` ne sait pas faire, ici une somme par client. */
export const debtsRepository = debtsApi.repository(
  { openByClient: { input: nothing, output: totals } },
  { debts: debtLines },
)

/** Son code pour Drizzle. */
export const drizzleDebts = debtsRepository.drizzle(({ db, tables, columns }) => ({
  openByClient: async () => {
    const { amount, client, status } = columns.debts
    const rows = await db
      .select({ client, total: sum(amount) })
      .from(tables.debts)
      .where(eq(status, 'open'))
      .groupBy(client)
      .orderBy(desc(sum(amount)))
    return rows.map((row) => ({ client: String(row.client), total: Number(row.total) }))
  },
}))

/** Les factures d'un mois, en centimes. */
const MONTH = [
  { amount: 2400, client: 'Boulangerie Martin', reference: 'WEB-001', status: 'open' },
  { amount: 1200, client: 'Boulangerie Martin', reference: 'MAIL-002', status: 'open' },
  { amount: 4900, client: 'Garage Petit', reference: 'WEB-003', status: 'open' },
  { amount: 4900, client: 'Garage Petit', reference: 'WEB-004', status: 'paid' },
  { amount: 900, client: 'Cabinet Roux', reference: 'DNS-005', status: 'open' },
] as const

const billMonth = debtsApi.command('billMonth', {
  title: 'Facturer le mois',
  input: nothing,
  output: z.number(),
})
const whoOwes = debtsApi.query('whoOwes', {
  title: 'Qui doit combien',
  input: nothing,
  output: totals,
})

/** Ce qu'une liste publique ouvre : ses filtres, ses tris, et une limite bornée. */
const invoicesAsked = z.object({
  limit: z.number().int().min(1).max(100).default(100),
  offset: z.number().int().min(0).default(0),
  search: z.string().optional(),
  sortBy: z.enum(['amount', 'client', 'reference']).default('reference'),
  sortDirection: z.enum(['asc', 'desc']).default('asc'),
  status: z.enum(['open', 'paid']).optional(),
})
const listInvoices = debtsApi.query('list', {
  title: 'Lister les factures',
  input: invoicesAsked,
  output: z.object({
    invoices: z.array(
      z.object({
        amount: z.number().int(),
        client: z.string(),
        id: z.string(),
        reference: z.string(),
        status: z.enum(['open', 'paid']),
      }),
    ),
    limit: z.number().int(),
    offset: z.number().int(),
    total: z.number().int(),
  }),
})
const debtsContract = debtsApi.define([billMonth, whoOwes, listInvoices, debtsRepository])

export const debts = (repository: RepositorySettings<typeof debtsRepository>) =>
  definePlugin(debtsContract, {
    commands: {
      billMonth: {
        handler: async (ctx) => {
          const created = await ctx.transaction((tx) => tx.createMany(debtLines, MONTH))
          return created.length
        },
      },
    },
    queries: {
      list: {
        handler: async (ctx, { limit, offset, search, sortBy, sortDirection, status }) => {
          // Une condition absente ne s'écrit pas.
          const where = {
            ...(status && { status }),
            ...(search && {
              OR: [
                { client: { contains: search, mode: 'insensitive' as const } },
                { reference: { contains: search, mode: 'insensitive' as const } },
              ],
            }),
          }
          const invoices = await ctx.db.list(debtLines, {
            limit,
            offset,
            sortBy: { direction: sortDirection, field: sortBy },
            where,
          })
          return {
            invoices: [...invoices],
            limit,
            offset,
            total: await ctx.db.count(debtLines, where),
          }
        },
      },
      whoOwes: { handler: (ctx) => ctx.repository.openByClient({}) },
    },
    repository,
    tables: [debtLines],
  })

const renewalsApi = contract('renewals', 1)
const renewalDetails = z.object({ lines: z.array(z.string()) })
const demoRenewals = renewalsApi.table('demo_renewals', {
  id: field.id(),
  amount: field.bigint(),
  customer: field.ref({ index: true }),
  details: field.json(renewalDetails).optional(),
  dueOn: field.date(),
  issuedAt: field.timestamp(),
})

// Le contrat laisse passer le texte : c'est le type du champ qui refuse.
const renew = renewalsApi.command('renew', {
  title: 'Renouveler',
  input: z.object({ dueOn: z.string(), issuedAt: z.string() }),
  output: z.object({
    amount: z.number().int(),
    customer: z.object({ id: z.string(), type: z.string() }),
    details: renewalDetails.nullable(),
    dueOn: z.iso.date(),
    id: z.string(),
    issuedAt: z.iso.datetime(),
  }),
})

export const renewals = () =>
  definePlugin(renewalsApi.define([renew]), {
    commands: {
      renew: {
        handler: async (ctx, { dueOn, issuedAt }) =>
          await ctx.transaction((tx) =>
            tx.create(demoRenewals, {
              // Au-delà de 2 147 483 647 centimes, un `integer` déborde.
              amount: 3_000_000_000,
              customer: { id: 'martin', type: 'customer' },
              details: { lines: ['Hébergement', 'Nom de domaine'] },
              dueOn,
              issuedAt,
            }),
          ),
      },
    },
    tables: [demoRenewals],
  })

/** Les relances parties, pour la page. */
export const reminded: string[] = []

const remind =
  (label: string) =>
  async (ctx: StepContext, { input }: { input: z.output<typeof oneBill> }) => {
    if ((await ctx.use(getBill)({ billId: input.billId })) === 'annulée') {
      return 'skipped'
    }
    reminded.push(label)
  }

export const billFollowUp = defineWorkflow({
  id: 'bill-follow-up',
  input: oneBill,
  steps: [
    { id: 'now', offsetDays: 0, run: remind('Première relance') },
    { id: 'in-3-days', offsetDays: 3, run: remind('Deuxième relance') },
    { id: 'in-7-days', offsetDays: 7, run: remind('Dernière relance') },
  ],
  stop: [when(BillVoided, (_ctx, { data }) => data.billId)],
  uses: [getBill],
  version: 1,
})
