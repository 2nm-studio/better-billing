import type { CloudEvent, Context, TaskDefinition } from '../src/core/index.js'
import { contract, definePlugin, field, on } from '../src/core/index.js'
import { schema, text } from './fixtures.js'

export const salesApi = contract('sales', 1)

export const salesTable = salesApi.table('shop_sales', {
  id: field.id(),
  status: field.enum(['pending', 'confirmed']),
})

export interface Confirmed {
  readonly saleId: string
}

const confirmed = schema(
  (value): value is Confirmed => typeof value === 'object' && value !== null && 'saleId' in value,
)

export const SaleConfirmed = salesApi.event('SaleConfirmed', {
  data: confirmed,
  type: 'shop.sale.confirmed',
  version: 1,
})

/** Un schéma qui accepte ce que JSON ne sait pas écrire. */
export const SaleDated = salesApi.event('SaleDated', {
  data: schema((value): value is unknown => true),
  type: 'shop.sale.dated',
  version: 1,
})

const run = salesApi.command('run', { input: text, output: text })

/** Un plugin qui publie ; `scenario` reçoit son contexte. */
export const sales = (
  scenario: (ctx: Context) => Promise<void> = () => Promise.resolve(),
  tasks?: Readonly<Record<string, TaskDefinition<Context>>>,
) =>
  definePlugin(salesApi.define([run, SaleConfirmed, SaleDated]), {
    commands: {
      run: {
        handler: async (ctx, value) => {
          await scenario(ctx)
          return value
        },
      },
    },
    tables: [salesTable],
    tasks,
  })

export const journalApi = contract('journal', 1)

export const journalTable = journalApi.table('shop_journal', {
  id: field.id(),
  saleId: field.string(),
})

export const SaleJournaled = journalApi.event('SaleJournaled', {
  data: confirmed,
  type: 'shop.sale.journaled',
  version: 1,
})

export type React = (context: Context, event: CloudEvent<Confirmed>) => Promise<void>

/** Écrit la vente, puis le dit. */
export const write: React = async (ctx, { data, subject }) => {
  await ctx.transaction(async (tx) => {
    await tx.create(journalTable, { saleId: data.saleId })
    await tx.publish(SaleJournaled, { saleId: data.saleId }, { subject })
  })
}

/** Un plugin qui écoute les ventes et publie à son tour. */
export const journal = (react: React = write) =>
  definePlugin(journalApi.define([SaleJournaled]), {
    on: [on(SaleConfirmed, react)],
    tables: [journalTable],
  })
