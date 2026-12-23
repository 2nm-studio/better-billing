import type { Context } from '../src/core/index.js'
import { contract, definePlugin, field } from '../src/core/index.js'
import { createOrder } from './additions-fixtures.js'
import { text } from './fixtures.js'

export const receiptsApi = contract('receipts', 1)

export const receiptsTable = receiptsApi.table('shop_receipts', {
  id: field.id(),
  number: field.string({ unique: true }),
  orderId: field.string({
    index: true,
    references: { field: 'id', model: 'shop_orders', onDelete: 'restrict' },
  }),
  previousId: field
    .string({ references: { field: 'id', model: 'shop_receipts', onDelete: 'set null' } })
    .optional(),
})

export const receiptLinesTable = receiptsApi.table(
  'shop_receipt_lines',
  {
    id: field.id(),
    position: field.integer(),
    receiptId: field.string({ references: { field: 'id', model: 'shop_receipts' } }),
  },
  { indexes: [{ fields: ['receiptId', 'position'], unique: true }] },
)

const run = receiptsApi.command('run', { input: text, output: text })

/** Un plugin dont les tables se lient ; `scenario` reçoit son contexte. */
export const receipts = (
  scenario: (ctx: Context<typeof createOrder>) => Promise<void> = () => Promise.resolve(),
) =>
  definePlugin(receiptsApi.define([run]), {
    commands: {
      run: {
        handler: async (ctx, value) => {
          await scenario(ctx)
          return value
        },
      },
    },
    requires: [createOrder],
    tables: [receiptsTable, receiptLinesTable],
  })
