/** La numérotation et l'idempotence sur un vrai serveur, avec plusieurs connexions. */
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { PgTable } from 'drizzle-orm/pg-core'
import { Client, Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { drizzleAdapter, drizzleSchema } from '../../src/adapters/drizzle.js'
import { createBilling } from '../../src/core/index.js'
import { invoicing } from '../../src/plugins/invoicing/index.js'
import { drizzleInvoicing } from '../../src/plugins/invoicing/repository/drizzle/index.js'
import { openMysql } from '../mysql-fixtures.js'

const EMISSIONS = 50

const options = {
  plugins: [
    invoicing({
      repository: { drizzle: drizzleInvoicing },
      currencies: ['XAF'],
      defaultCurrency: 'XAF',
      issuer: { details: { name: 'Clinique' }, ref: { id: 'akwa', type: 'company' } },
      numbering: { format: 'FAC-{sequence:4}', sequenceId: 'invoices' },
    }),
  ],
}

const openPostgres = async () => {
  const url = process.env.POSTGRES_URL ?? ''
  const name = `bb_test_${randomUUID().replaceAll('-', '')}`
  const admin = new Client({ connectionString: url })
  await admin.connect()
  await admin.query(`create database ${name}`)
  const target = new URL(url)
  target.pathname = `/${name}`
  const pool = new Pool({ connectionString: target.href, max: 10 })
  const folder = mkdtempSync(fileURLToPath(new URL('.generated-', import.meta.url)))
  let schema: Record<string, PgTable>
  try {
    const file = join(folder, 'schema.ts')
    writeFileSync(file, drizzleSchema(options, { provider: 'pg' }))
    schema = await import(/* @vite-ignore */ pathToFileURL(file).href)
  } finally {
    rmSync(folder, { force: true, recursive: true })
  }
  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema))
  await pool.query(statements.join('\n'))
  return {
    adapter: drizzleAdapter(drizzle(pool, { schema }), { provider: 'pg', schema }),
    close: async () => {
      await pool.end()
      await admin.query(`drop database ${name}`)
      await admin.end()
    },
  }
}

const open = async () =>
  process.env.MYSQL_URL ? await openMysql(options, false) : await openPostgres()

describe('invoices issued at the same time', () => {
  let database: Awaited<ReturnType<typeof open>>
  const billing = () => createBilling({ ...options, database: database.adapter }).invoicing
  const request = (key: string) => ({
    idempotencyKey: key,
    lines: [{ description: 'Soin', quantity: 1, unitAmountMinor: 1000 }],
    recipient: { details: { name: 'Awa' }, ref: { id: 'p-42', type: 'patient' } },
  })

  beforeAll(async () => {
    database = await open()
  }, 60_000)
  afterAll(async () => {
    await database.close()
  })

  it('get numbers that follow each other, without a hole', async () => {
    const api = billing()

    const invoices = await Promise.all(
      Array.from({ length: EMISSIONS }, (_, index) => api.issue(request(`n${index}`))),
    )

    expect(invoices.map((invoice) => invoice.number)).toHaveLength(EMISSIONS)
    expect(new Set(invoices.map((invoice) => invoice.number))).toEqual(
      new Set(
        Array.from(
          { length: EMISSIONS },
          (_, index) => `FAC-${String(index + 1).padStart(4, '0')}`,
        ),
      ),
    )
  }, 60_000)

  it('make one document for one key', async () => {
    const api = billing()

    const invoices = await Promise.all(Array.from({ length: 10 }, () => api.issue(request('same'))))

    expect(new Set(invoices.map((invoice) => invoice.invoiceId)).size).toBe(1)
  }, 60_000)

  it('are added up per recipient by the repository', async () => {
    const [group] = await billing().receivables({ limit: 10 })

    expect(group).toEqual({
      currency: 'XAF',
      dueMinor: (EMISSIONS + 1) * 1000,
      invoices: EMISSIONS + 1,
      recipient: { id: 'p-42', type: 'patient' },
    })
  })

  it('take each payment once, and lose none', async () => {
    const api = billing()
    const { invoiceId } = await api.issue(request('paid'))
    const pay = (paymentId: string, key: string) =>
      api.recordPayment({
        amountMinor: 100,
        currency: 'XAF',
        idempotencyKey: key,
        invoiceId,
        paymentId,
      })

    await Promise.all([
      ...Array.from({ length: 10 }, (_, index) => pay('one', `same-${index}`)),
      ...Array.from({ length: 5 }, (_, index) => pay(`p${index}`, `other-${index}`)),
    ])

    await expect(api.get({ invoiceId })).resolves.toMatchObject({ dueMinor: 400, paidMinor: 600 })
  }, 60_000)
})
