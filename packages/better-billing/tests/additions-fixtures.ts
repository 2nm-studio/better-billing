import type { Context, SchemaOptions } from '../src/core/index.js'
import { contract, definePlugin, field } from '../src/core/index.js'
import { schema, text } from './fixtures.js'

export interface Order {
  readonly reference: string
}

export interface OrderView extends Order {
  readonly id: string
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null

/** Strict : une clé en trop est refusée, les champs ajoutés ne doivent pas lui parvenir. */
const order = schema(
  (value): value is Order =>
    isRecord(value) &&
    Object.keys(value).join(',') === 'reference' &&
    typeof value.reference === 'string',
)

const isView = (value: unknown): value is OrderView =>
  isRecord(value) && typeof value.id === 'string' && typeof value.reference === 'string'

const view = schema(isView)
const maybeView = schema((value): value is OrderView | null => value === null || isView(value))
const views = schema(
  (value): value is readonly OrderView[] => Array.isArray(value) && value.every(isView),
)

export const ordersApi = contract('orders', 1)

export const ordersTable = ordersApi.table('shop_orders', {
  id: field.id(),
  reference: field.string(),
})

export const createOrder = ordersApi.command('create', {
  input: order,
  output: view,
  returns: ordersTable,
  writes: ordersTable,
})
export const getOrder = ordersApi.query('get', {
  input: text,
  output: maybeView,
  returns: ordersTable,
})
export const listOrders = ordersApi.query('list', {
  input: text,
  output: views,
  returns: ordersTable,
})

const ordersContract = ordersApi.define([createOrder, getOrder, listOrders])

export const orders = <const S extends SchemaOptions = Record<never, never>>(options?: S) =>
  definePlugin(ordersContract, {
    commands: {
      create: {
        handler: async (ctx, { reference }) => {
          const { id } = await ctx.transaction((tx) => tx.create(ordersTable, { reference }))
          return { id, reference }
        },
      },
    },
    queries: {
      get: { handler: async (ctx, id) => await ctx.db.find(ordersTable, { id }) },
      list: {
        handler: async (ctx, reference) =>
          await ctx.db.list(ordersTable, { limit: 10, where: { reference } }),
      },
    },
    schema: options,
    tables: [ordersTable],
  })

/** Les champs que l'application ajoute à la table des commandes. */
export const hostFields = {
  shop_orders: {
    additionalFields: {
      internalRef: { required: false, type: 'string' },
      source: { defaultValue: 'app', input: false, type: ['app', 'import'] },
      stamp: { defaultValue: () => 'generated', required: false, type: 'string' },
    },
  },
} as const satisfies SchemaOptions

export const posApi = contract('pos', 1)

export const orderChannel = posApi.extend(ordersTable, {
  channel: field.enum(['web', 'shop'], { defaultValue: 'web' }),
  terminal: field.string({ returned: false }).optional(),
})

const run = posApi.command('run', { input: text, output: text })

/** Un plugin qui ajoute deux champs aux commandes ; `scenario` reçoit son contexte. */
export const pos = (
  scenario: (ctx: Context<typeof createOrder>) => Promise<void> = () => Promise.resolve(),
) =>
  definePlugin(posApi.define([run]), {
    commands: {
      run: {
        handler: async (ctx, value) => {
          await scenario(ctx)
          return value
        },
      },
    },
    requires: [createOrder],
    tables: [orderChannel],
  })
