// Des plugins témoins : `digest` dépend de `notes`, `bills` montre l'autorisation, `debts` son
// repository, `renewals` les types de champs.
import type { QueryContext, RepositorySettings } from '@2nm-studio/better-billing'
import { contract, definePlugin, field, on } from '@2nm-studio/better-billing'
import type {} from '@2nm-studio/better-billing/adapters/drizzle'
import { desc, eq, sum } from 'drizzle-orm'
import { z } from 'zod'

const notesApi = contract('notes', 1)

export const addNote = notesApi.command('add', {
  input: z.object({ style: z.enum(['plain', 'shout']), text: z.string().trim().min(1).max(60) }),
  output: z.string(),
})
export const listNotes = notesApi.query('list', {
  input: z.object({}),
  output: z.array(z.string()),
})
export const NoteAddedData = z.object({ text: z.string() })
export const NoteAdded = notesApi.event('NoteAdded', {
  data: NoteAddedData,
  type: 'playground.note.added',
  version: 1,
})
export const noteStyle = notesApi.slot('style', {
  apply: { input: z.string(), output: z.string() },
})

const notesContract = notesApi.define([addNote, listNotes, NoteAdded, noteStyle])

const plain = noteStyle.fill('plain', { apply: (text) => text })
const shout = noteStyle.fill('shout', { apply: (text) => text.toLocaleUpperCase('fr') })

export const notes = () => {
  const saved: string[] = []

  return definePlugin(notesContract, {
    commands: {
      add: {
        handler: async (ctx, { style, text }) => {
          const chosen = ctx.slot(noteStyle).get(style)
          const note = chosen ? await chosen.apply(text) : text
          saved.push(note)
          // Le fait est enregistré dans la base de l'application.
          await ctx.transaction(async (tx) => {
            await tx.publish(NoteAdded, { text: note })
          })
          return note
        },
      },
    },
    queries: { list: { handler: () => [...saved] } },
    slots: { style: [plain, shout] },
  })
}

const digestApi = contract('digest', 1)
const summary = digestApi.query('summary', { input: z.object({}), output: z.string() })

const entries = digestApi.table('digest_entries', { id: field.id(), note: field.string() })

/** Pour le parcours : la page fait tomber l'écouteur en panne. */
export const outages = new Set<string>()

export const digest = () =>
  definePlugin(digestApi.define([summary]), {
    on: [
      on(NoteAdded, async (ctx, event) => {
        if (outages.has('digest')) {
          throw new Error('digest est en panne')
        }
        await ctx.transaction(async (tx) => {
          await tx.create(entries, { note: event.data.text })
        })
      }),
    ],
    tables: [entries],
    queries: {
      summary: {
        handler: async (ctx) => {
          const all = await ctx.use(listNotes)({})
          const label = all.length > 1 ? 'notes' : 'note'
          return all.length === 0 ? 'Aucune note' : `${all.length} ${label} : ${all.join(' · ')}`
        },
      },
    },
    requires: [listNotes],
  })

const billsApi = contract('bills', 1)
const nothing = z.object({})
const oneBill = z.object({ billId: z.string() })

const issueBill = billsApi.command('issue', { input: nothing, output: z.string() })
const getBill = billsApi.query('get', { input: oneBill, output: z.string() })
const voidBill = billsApi.command('void', { input: oneBill, output: z.string() })
const BillVoided = billsApi.event('BillVoided', {
  data: oneBill,
  type: 'playground.bill.voided',
  version: 1,
})

const demoBills = billsApi.table('demo_bills', {
  id: field.id(),
  recipientId: field.string(),
  status: field.enum(['open', 'voided']),
})

/** À qui est la facture ; `null` si elle n'existe pas. */
const recipientOf = async (ctx: QueryContext, billId: string) => {
  const bill = await ctx.db.find(demoBills, { id: billId })
  return bill && [{ as: 'recipient', ref: { id: bill.recipientId, type: 'user' } }]
}

export const bills = () =>
  definePlugin(billsApi.define([issueBill, getBill, voidBill, BillVoided]), {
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
          concerns: async (ctx, { billId }) => await recipientOf(ctx, billId),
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
          concerns: async (ctx, { billId }) => await recipientOf(ctx, billId),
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

const billMonth = debtsApi.command('billMonth', { input: nothing, output: z.number() })
const whoOwes = debtsApi.query('whoOwes', { input: nothing, output: totals })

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
