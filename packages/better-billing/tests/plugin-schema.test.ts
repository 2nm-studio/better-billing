/** Chaque plugin fourni laisse l'application dire les noms de ses tables et ajouter des colonnes. */

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { PrismaPg } from '@prisma/adapter-pg'
import { drizzle } from 'drizzle-orm/pglite'
import { afterAll, describe, expect, test as it } from 'vitest'
import { drizzleAdapter, drizzleSchema } from '../src/adapters/drizzle.js'
import { prismaAdapter, prismaSchema } from '../src/adapters/prisma.js'
import { describeTables } from '../src/core/database/describe.js'
import type { Plugin, SchemaOptions } from '../src/core/index.js'
import { createBilling } from '../src/core/index.js'
import { auditor } from '../src/plugins/auditor/index.js'
import { catalog } from '../src/plugins/catalog/index.js'
import { checkoutPortal } from '../src/plugins/checkout-portal/index.js'
import { entitlements } from '../src/plugins/entitlements/index.js'
import { invoicing } from '../src/plugins/invoicing/index.js'
import { drizzleInvoicing } from '../src/plugins/invoicing/repository/drizzle/index.js'
import { prismaInvoicing } from '../src/plugins/invoicing/repository/prisma/index.js'
import { notifications } from '../src/plugins/notifications/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { subscriptions } from '../src/plugins/subscriptions/index.js'
import { webhooks } from '../src/plugins/webhooks/index.js'
import { workflows } from '../src/plugins/workflows/index.js'
import { openServer, prismaDiff } from './database-fixtures.js'

type Make = (schema?: SchemaOptions) => Plugin

const clinic = {
  currencies: ['XAF'],
  defaultCurrency: 'XAF',
  issuer: { details: { name: 'Clinique' }, ref: { id: 'akwa', type: 'company' } },
  repository: { drizzle: drizzleInvoicing, prisma: prismaInvoicing },
} as const

const invoices = (schema?: SchemaOptions) => invoicing({ ...clinic, schema })

const makers: readonly Make[] = [
  (schema) => auditor({ schema }),
  (schema) => catalog({ schema }),
  (schema) => checkoutPortal({ schema, page: '/pay', publicUrl: 'https://pay.example.com' }),
  (schema) => entitlements({ schema }),
  invoices,
  (schema) => notifications({ channels: [], schema }),
  (schema) => payments({ providers: [manualProvider()], schema }),
  (schema) => subscriptions({ schema }),
  (schema) => webhooks({ schema }),
  (schema) => workflows([], { schema }),
]

/** Toutes les tables d'un plugin renommées `x_…`, et une colonne de plus sur chacune. */
const moved = (make: Make): Plugin =>
  make(
    Object.fromEntries(
      make().tables.map(({ name }) => [
        name,
        {
          additionalFields: { tenant: { defaultValue: 'main', type: 'string' } },
          modelName: `x_${name}`,
        },
      ]),
    ),
  )

const plugins = makers.map(moved)

const workspace = mkdtempSync(fileURLToPath(new URL('.generated-', import.meta.url)))
afterAll(() => {
  rmSync(workspace, { force: true, recursive: true })
})

const PRISMA = fileURLToPath(new URL('../node_modules/.bin/prisma', import.meta.url))
const tenant = { defaultValue: 'main', type: 'string' } as const
const movedSchema = {
  billing_features: { additionalFields: { tenant }, modelName: 'x_billing_features' },
  billing_products: { additionalFields: { tenant }, modelName: 'x_billing_products' },
}
const everyInvoiceTable = Object.fromEntries(
  invoices().tables.map(({ name }) => [
    name,
    { additionalFields: { tenant }, modelName: `x_${name}` },
  ]),
)

// Les colonnes que `receivables` lit, renommées elles aussi.
const movedInvoices = {
  ...everyInvoiceTable,
  billing_invoices: {
    additionalFields: { tenant },
    fields: {
      currency: 'devise',
      dueMinor: 'reste',
      recipient: 'client',
      status: 'etat',
    },
    modelName: 'x_billing_invoices',
  },
}

describe('the schema option of the provided plugins', () => {
  it('renames every table and adds columns to it', () => {
    const described = [...describeTables(plugins)]
    const owned = new Set(plugins.flatMap(({ tables }) => tables.map(({ name }) => name)))
    const own = described.filter(([table]) => owned.has(table.name))

    expect(own.length).toBeGreaterThan(20)
    for (const [table, description] of own) {
      expect(description.modelName).toBe(`x_${table.name}`)
    }
  })

  it('reaches the database: generated tables, a written column and a hand-written query', async () => {
    const options = { plugins: [catalog({ schema: movedSchema }), invoices(movedInvoices)] }
    const content = drizzleSchema(options, { provider: 'pg' })
    const path = join(workspace, 'moved.ts')
    writeFileSync(path, content)
    const schema = await import(pathToFileURL(path).href)
    const { generateDrizzleJson, generateMigration } = await import('drizzle-kit/api')
    const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema))
    const client = new PGlite()
    await client.exec(statements.join('\n'))
    const billing = createBilling({
      database: drizzleAdapter(drizzle(client), { provider: 'pg', schema }),
      plugins: [catalog({ schema: movedSchema }), invoices(movedInvoices)],
    })
    await billing.catalog.createProduct({ key: 'seat', kind: 'service', name: 'Seat' })
    const written = await client.query('select tenant from x_billing_products')
    const owed = await billing.invoicing.receivables({ limit: 10 })
    await client.close()

    expect(written.rows).toMatchObject([{ tenant: 'main' }])
    expect(owed).toBeDefined()
    expect(content).toContain("pgTable('x_billing_invoices'")
  })

  it('reaches the database through Prisma too', async () => {
    const options = {
      plugins: [catalog({ schema: movedSchema }), invoices(movedInvoices)],
    }
    const directory = join(workspace, 'prisma')
    mkdirSync(directory)
    const header = [
      'generator client {',
      '  provider = "prisma-client"',
      '  output = "./generated"',
      '  importFileExtension = "js"',
      '}',
      'datasource db {',
      '  provider = "postgresql"',
      '}',
      '',
    ].join('\n')
    const file = join(directory, 'schema.prisma')
    writeFileSync(file, prismaSchema(options, { provider: 'postgresql', schema: header }))
    execFileSync(PRISMA, ['generate', '--schema', file], {
      env: { ...process.env, CHECKPOINT_DISABLE: '1' },
    })
    const { PrismaClient } = await import(
      pathToFileURL(join(directory, 'generated', 'client.ts')).href
    )
    const { close, wire } = await openServer(prismaDiff('--from-empty', '--to-schema', file))
    const prisma = new PrismaClient({ adapter: new PrismaPg(await wire()) })
    const billing = createBilling({
      ...options,
      database: prismaAdapter(prisma, { provider: 'postgresql' }),
    })
    await billing.catalog.createProduct({ key: 'seat', kind: 'service', name: 'Seat' })
    const written = await prisma.x_billing_products.findMany()
    const owed = await billing.invoicing.receivables({ limit: 10 })
    await prisma.$disconnect()
    await close()

    expect(written).toMatchObject([{ tenant: 'main' }])
    expect(owed).toStrictEqual([])
  })
})
