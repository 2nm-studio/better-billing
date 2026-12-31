/** Les renouvellements d'un hébergeur : un champ de chaque type. */
import { z } from 'zod'
import type { Context, DatabaseAdapter } from '../src/core/index.js'
import { contract, createBilling, definePlugin, field } from '../src/core/index.js'
import { text } from './fixtures.js'

export const details = z.object({ lines: z.array(z.string()), note: z.string().optional() })

const api = contract('renewals', 1)

export const renewals = api.table('shop_renewals', {
  amount: field.bigint({ index: true }),
  credit: field.bigint({ defaultValue: 0 }),
  customer: field.ref({ index: true }),
  details: field.json(details).optional(),
  dueOn: field.date({ index: true }),
  id: field.id(),
  issuedAt: field.timestamp({ defaultValue: () => new Date().toISOString() }),
  mandate: field.ref({ unique: true }).optional(),
  openedAt: field.timestamp({ defaultValue: '2026-01-01T00:00:00.000Z' }),
  paidAt: field.timestamp().optional(),
  since: field.date({ defaultValue: '2026-01-01' }),
  tags: field.json(z.array(z.string()), { defaultValue: [] }),
})

const run = api.command('run', { input: text, output: text })

export const renewalsPlugin = (scenario: (ctx: Context) => Promise<void>) =>
  definePlugin(api.define([run]), {
    commands: {
      run: {
        handler: async (ctx, value) => {
          await scenario(ctx)
          return value
        },
      },
    },
    tables: [renewals],
  })

export const inRenewals = async (
  database: DatabaseAdapter,
  scenario: (ctx: Context) => Promise<void>,
) => {
  await createBilling({ database, plugins: [renewalsPlugin(scenario)] }).renewals.run('go')
}
