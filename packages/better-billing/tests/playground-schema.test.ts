/**
 * Les tables du playground sont des fichiers générés. Ce test échoue quand un
 * plugin en change. Pour les réécrire : `UPDATE_PLAYGROUND=1 pnpm exec vitest run
 * tests/playground-schema.test.ts`, puis `pnpm exec ultracite fix apps/playground`.
 */
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api'
import { getTableName, is } from 'drizzle-orm'
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'
import { drizzleSchema } from '../src/adapters/drizzle.js'
import type { Plugin } from '../src/core/index.js'
import { contract, definePlugin, on } from '../src/core/index.js'
import { auditor } from '../src/plugins/auditor/index.js'
import { catalog } from '../src/plugins/catalog/index.js'
import { checkout } from '../src/plugins/checkout/index.js'
import { entitlements } from '../src/plugins/entitlements/index.js'
import { invoicing } from '../src/plugins/invoicing/index.js'
import { drizzleInvoicing } from '../src/plugins/invoicing/repository/drizzle/index.js'
import { NotificationRejected } from '../src/plugins/notifications/contract/index.js'
import { notifications } from '../src/plugins/notifications/index.js'
import { events as paymentEvents, payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { subscriptions } from '../src/plugins/subscriptions/index.js'
import { webhooks } from '../src/plugins/webhooks/index.js'
import { workflows } from '../src/plugins/workflows/index.js'

/** L'application de l'essai réagit à un événement : d'où les tables d'événements. */
const listening = definePlugin(contract('listening', 1).define([]), {
  on: [on(NotificationRejected, () => Promise.resolve())],
})

const money = () => payments({ providers: [manualProvider()] })

/** Un essai du playground, et les plugins qui lui donnent des tables. */
const trials: Readonly<Record<string, readonly Plugin[]>> = {
  invoicing: [
    notifications({ channels: [] }),
    invoicing({
      currencies: ['XAF'],
      defaultCurrency: 'XAF',
      delivery: {},
      issuer: { details: { name: 'x' }, ref: { id: 'x', type: 'company' } },
      repository: { drizzle: drizzleInvoicing },
    }),
    workflows([]),
    money(),
    checkout({ page: '/paiement', publicUrl: 'http://127.0.0.1:6050' }),
    webhooks({ secret: () => 'x', sends: paymentEvents }),
  ],
  notifications: [notifications({ channels: [] }), listening],
  subscriptions: [
    catalog(),
    money(),
    subscriptions(),
    entitlements(),
    notifications({ channels: [] }),
    workflows([]),
  ],
}

const TABLE = /pgTable\(\s*'(?<table>\w+)'/gu

const folder = (trial: string) => new URL(`../../../apps/playground/src/${trial}/`, import.meta.url)

/** Les tables et leurs colonnes, sans la mise en forme du fichier. */
const shapeOf = (module: Readonly<Record<string, unknown>>) =>
  Object.values(module)
    .filter((table): table is PgTable => is(table, PgTable))
    .map((table) => {
      const columns = getTableConfig(table).columns.map(
        (column) => `${column.name} ${column.getSQLType()} ${column.notNull}`,
      )
      return `${getTableName(table)}: ${columns.sort((a, b) => a.localeCompare(b)).join(', ')}`
    })
    .sort((a, b) => a.localeCompare(b))

describe('the tables of the playground', () => {
  // L'onglet Composition écrit sa base à la main : chaque table doit y être.
  it('composition declares every table of its library plugins', () => {
    const generated = drizzleSchema(
      { plugins: [money(), workflows([]), auditor()] },
      { provider: 'pg' },
    )
    const written = readFileSync(new URL('database.ts', folder('composition')), 'utf8')
    for (const { groups } of generated.matchAll(TABLE)) {
      expect(written).toContain(`create table ${groups?.table} (`)
    }
  })

  it.each(Object.entries(trials))('%s is up to date', async (trial, plugins) => {
    const generated = drizzleSchema({ plugins }, { provider: 'pg' })
    // Écrit à côté des tests, pour l'importer comme un module.
    const copy = new URL(`./.playground-${trial}.generated.ts`, import.meta.url)
    writeFileSync(copy, generated)
    const expected = await import(copy.href)
    rmSync(copy)
    if (process.env.UPDATE_PLAYGROUND) {
      writeFileSync(new URL('schema.ts', folder(trial)), generated)
      const statements = await generateMigration(
        generateDrizzleJson({}),
        generateDrizzleJson(expected),
      )
      writeFileSync(
        new URL('ddl.ts', folder(trial)),
        `/** Le SQL des tables de schema.ts, tiré par drizzle-kit. */\nexport const ddl = \`\n${statements.join('\n\n')}\n\`\n`,
      )
    }
    const written = await import(new URL('schema.ts', folder(trial)).href)
    expect(shapeOf(written)).toEqual(shapeOf(expected))
    const ddl = readFileSync(new URL('ddl.ts', folder(trial)), 'utf8')
    expect(ddl.match(/CREATE TABLE/gu)).toHaveLength(shapeOf(expected).length)
  })
})
