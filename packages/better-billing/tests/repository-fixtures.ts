/** Un plugin qui compte ses paiements par commande : ce que `ctx.db` ne sait pas faire. */
import { asc, count, eq } from 'drizzle-orm'
import type {} from '../src/adapters/drizzle.js'
import type { RepositorySettings, SchemaOptions } from '../src/core/index.js'
import { contract, definePlugin, field } from '../src/core/index.js'
import { paymentsTable } from './database-fixtures.js'
import { schema, text } from './fixtures.js'
import type { Prisma } from './prisma/generated/client.js'

/** Ce que l'application déclare une fois pour typer son code Prisma. */
declare module '../src/core/index.js' {
  interface Register {
    readonly prisma: Prisma.TransactionClient
  }
}

type Status = 'confirmed' | 'failed' | 'pending'

interface Total {
  readonly orderId: string
  readonly payments: number
}

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null

const byStatus = schema(
  (value): value is { readonly status: Status } =>
    isObject(value) && 'status' in value && typeof value.status === 'string',
)
const isTotal = (value: unknown): value is Total =>
  isObject(value) &&
  'orderId' in value &&
  typeof value.orderId === 'string' &&
  'payments' in value &&
  typeof value.payments === 'number'
const totals = schema(
  (value): value is readonly Total[] => Array.isArray(value) && value.every(isTotal),
)
const amount = schema((value): value is number => Number.isInteger(value))
const orderList = schema(
  (value): value is readonly string[] =>
    Array.isArray(value) && value.every((item) => typeof item === 'string'),
)

const api = contract('payments', 1)

export const paymentsRepository = api.repository(
  {
    countByOrder: { input: byStatus, output: totals },
    total: { input: byStatus, output: amount },
  },
  { payments: paymentsTable },
)

const countByOrder = api.query('countByOrder', { input: byStatus, output: totals })
const total = api.query('total', { input: byStatus, output: amount })
/** Crée des paiements, puis les compte dans la même transaction. */
const record = api.command('record', { input: orderList, output: amount })
const reach = api.command('reach', { input: byStatus, output: amount })

const repositoryContract = api.define([countByOrder, total, record, reach, paymentsRepository])

export const counting = (
  options: {
    readonly repository?: RepositorySettings<typeof paymentsRepository> | undefined
    readonly schema?: SchemaOptions | undefined
  } = {},
) =>
  definePlugin(repositoryContract, {
    commands: {
      reach: {
        handler: async (ctx, input) =>
          await ctx.transaction(async () => await ctx.repository.total(input)),
      },
      record: {
        handler: async (ctx, orderIds) =>
          await ctx.transaction(async (tx) => {
            await tx.createMany(
              paymentsTable,
              orderIds.map((orderId) => ({ amountMinor: '100', orderId, status: 'pending' })),
            )
            return await tx.repository.total({ status: 'pending' })
          }),
      },
    },
    queries: {
      countByOrder: { handler: (ctx, input) => ctx.repository.countByOrder(input) },
      total: { handler: (ctx, input) => ctx.repository.total(input) },
    },
    repository: options.repository,
    schema: options.schema,
    tables: [paymentsTable],
  })

export const drizzlePayments = paymentsRepository.drizzle(({ db, tables, columns }) => ({
  countByOrder: async ({ status }) => {
    const { orderId } = columns.payments
    const rows = await db
      .select({ orderId, payments: count() })
      .from(tables.payments)
      .where(eq(columns.payments.status, status))
      .groupBy(orderId)
      .orderBy(asc(orderId))
    return rows.map((row) => ({ orderId: String(row.orderId), payments: Number(row.payments) }))
  },
  total: async ({ status }) => {
    const [row] = await db
      .select({ payments: count() })
      .from(tables.payments)
      .where(eq(columns.payments.status, status))
    return Number(row?.payments ?? 0)
  },
}))

export const prismaPayments = paymentsRepository.prisma(({ db }) => ({
  countByOrder: async ({ status }) => {
    const rows = await db.billing_payments.groupBy({
      _count: true,
      by: ['orderId'],
      orderBy: { orderId: 'asc' },
      where: { status },
    })
    return rows.map((row) => ({ orderId: row.orderId, payments: row._count }))
  },
  total: async ({ status }) => await db.billing_payments.count({ where: { status } }),
}))

export const bothRepositories = { drizzle: drizzlePayments, prisma: prismaPayments }

/** La table de l'application, renommée : son code Prisma connaît ses noms. */
export const renamedPrisma = paymentsRepository.prisma(({ db }) => ({
  countByOrder: async ({ status }) => {
    const rows = await db.transaction.groupBy({
      _count: true,
      by: ['orderRef'],
      orderBy: { orderRef: 'asc' },
      where: { status },
    })
    return rows.map((row) => ({ orderId: row.orderRef, payments: row._count }))
  },
  total: async ({ status }) => await db.transaction.count({ where: { status } }),
}))

/** Deux tables dans un même repository : une jointure. */
const reportingApi = contract('reporting', 1)

// Les deux tables du plugin, sur les tables physiques déjà présentes en base.
const paid = reportingApi.table('billing_payments', {
  amountMinor: field.string(),
  id: field.id(),
  note: field.string().optional(),
  orderId: field.string(),
  status: field.enum(['pending', 'confirmed', 'failed']),
})
const items = reportingApi.table('ledger_lines', {
  id: field.id(),
  note: field.string().optional(),
  orderId: field.string(),
  quantity: field.integer().optional(),
  urgent: field.boolean().optional(),
})

export const reportingRepository = reportingApi.repository(
  { linked: { input: text, output: amount } },
  { lines: items, payments: paid },
)

const linked = reportingApi.query('linked', { input: text, output: amount })
const seed = reportingApi.command('seed', { input: orderList, output: amount })

export const reporting = definePlugin(reportingApi.define([linked, seed, reportingRepository]), {
  commands: {
    seed: {
      handler: async (ctx, orderIds) =>
        await ctx.transaction(async (tx) => {
          await tx.createMany(
            paid,
            orderIds.map((orderId) => ({ amountMinor: '100', orderId, status: 'pending' })),
          )
          const created = await tx.createMany(items, [{ orderId: 'a' }, { orderId: 'a' }])
          return created.length
        }),
    },
  },
  queries: { linked: { handler: (ctx, orderId) => ctx.repository.linked(orderId) } },
  repository: {
    drizzle: reportingRepository.drizzle(({ db, tables, columns }) => ({
      linked: async (orderId) => {
        const [row] = await db
          .select({ found: count() })
          .from(tables.payments)
          .innerJoin(tables.lines, eq(columns.payments.orderId, columns.lines.orderId))
          .where(eq(columns.payments.orderId, orderId))
        return Number(row?.found ?? 0)
      },
    })),
    prisma: reportingRepository.prisma(({ db }) => ({
      linked: async (orderId) => {
        const payments = await db.billing_payments.count({ where: { orderId } })
        return payments * (await db.ledger_lines.count({ where: { orderId } }))
      },
    })),
  },
  tables: [paid, items],
})
