import { afterAll, beforeAll, beforeEach, describe, expect, it as test } from 'vitest'
import type { CompositionCode, DatabaseCode } from '../src/core/index.js'
import { contract, createBilling, definePlugin, ValidationError } from '../src/core/index.js'
import type { TestDatabase } from './database-fixtures.js'
import { databases, paymentsTable } from './database-fixtures.js'
import { text } from './fixtures.js'
import {
  bothRepositories,
  counting,
  drizzlePayments,
  paymentsRepository,
  prismaPayments,
  renamedPrisma,
  reporting,
} from './repository-fixtures.js'

const refusal = (code: CompositionCode) => expect.objectContaining({ code })
const refusedBy = (code: DatabaseCode) => ({ code, name: 'DatabaseError' })

describe.each(databases)('the repository of a plugin with $name', ({ name, open }) => {
  let database: TestDatabase
  const isPrisma = name.startsWith('Prisma')

  beforeAll(async () => {
    database = await open()
  }, 30_000)
  beforeEach(async () => {
    await database.exec('delete from billing_payments; delete from transactions;')
  })
  afterAll(async () => {
    await database.close()
  })

  const composed = (options: Parameters<typeof counting>[0] = {}) =>
    createBilling({
      database: database.adapter,
      plugins: [counting({ repository: bothRepositories, ...options })],
    })

  const pending = { status: 'pending' } as const

  test('reads what the common functions cannot, with the code of the running ORM', async () => {
    const billing = composed()
    await billing.payments.record(['b', 'a', 'a'])

    await expect(billing.payments.countByOrder(pending)).resolves.toEqual([
      { orderId: 'a', payments: 2 },
      { orderId: 'b', payments: 1 },
    ])
  })

  test('joins several tables of its plugin', async () => {
    await database.exec('delete from ledger_lines')
    const billing = createBilling({ database: database.adapter, plugins: [reporting] })
    await billing.reporting.seed(['a', 'b'])

    await expect(billing.reporting.linked('a')).resolves.toBe(2)
    await expect(billing.reporting.linked('b')).resolves.toBe(0)
  })

  test('follows the open transaction', async () => {
    await expect(composed().payments.record(['a', 'b'])).resolves.toBe(2)
  })

  test('is not reachable around an open transaction', async () => {
    await expect(composed().payments.reach(pending)).rejects.toMatchObject(
      refusedBy('DB_IN_TRANSACTION'),
    )
  })

  test('checks what it receives and what the code returns', async () => {
    const lying = bothRepositories.drizzle.extend(() => ({
      total: () => Promise.resolve(Number.NaN),
    }))
    const lyingPrisma = bothRepositories.prisma.extend(() => ({
      total: () => Promise.resolve(Number.NaN),
    }))
    const billing = composed({ repository: { drizzle: lying, prisma: lyingPrisma } })
    const wrong: { status: 'pending' } = JSON.parse('{}')

    await expect(billing.payments.total(wrong)).rejects.toThrow(ValidationError)
    await expect(billing.payments.total(pending)).rejects.toMatchObject({ code: 'OUTPUT_INVALID' })
  })

  test('can be extended: some functions rewritten, the others kept', async () => {
    const doubled = drizzlePayments.extend(({ base }) => ({
      total: async (input) => (await base.total(input)) * 2,
    }))
    const doubledPrisma = prismaPayments.extend(({ base }) => ({
      total: async (input) => (await base.total(input)) * 2,
    }))
    const billing = composed({ repository: { drizzle: doubled, prisma: doubledPrisma } })
    await billing.payments.record(['a'])

    await expect(billing.payments.total(pending)).resolves.toBe(2)
    await expect(billing.payments.countByOrder(pending)).resolves.toEqual([
      { orderId: 'a', payments: 1 },
    ])
  })

  test('follows the names the application gave to the tables', async () => {
    const billing = composed({
      repository: { drizzle: drizzlePayments, prisma: renamedPrisma },
      schema: {
        billing_payments: { fields: { orderId: 'orderRef' }, modelName: database.existing },
      },
    })
    await billing.payments.record(['a'])

    await expect(billing.payments.countByOrder(pending)).resolves.toEqual([
      { orderId: 'a', payments: 1 },
    ])
    await expect(database.rows('billing_payments')).resolves.toEqual([])
  })

  test('refuses to start without code for the running ORM', () => {
    const other = isPrisma ? { drizzle: drizzlePayments } : { prisma: prismaPayments }

    expect(() => composed({ repository: other })).toThrow(refusal('REPOSITORY_UNSUPPORTED'))
    expect(() => composed({ repository: undefined })).toThrow(refusal('REPOSITORY_UNSUPPORTED'))
  })

  test('refuses to start with code that does not match the declaration', () => {
    const extra = { surprise: () => Promise.resolve(1), total: () => Promise.resolve(1) }
    const unknown = {
      drizzle: drizzlePayments.extend(() => extra),
      prisma: prismaPayments.extend(() => extra),
    }
    const swapped = { drizzle: prismaPayments, prisma: drizzlePayments }

    expect(() => composed({ repository: unknown })).toThrow(refusal('REPOSITORY_INVALID'))
    expect(() => composed({ repository: swapped })).toThrow(refusal('REPOSITORY_INVALID'))
  })

  test('refuses a repository on a table its plugin does not declare', () => {
    const api = contract('audit', 1)
    const repository = api.repository(
      { total: { input: text, output: text } },
      { payments: paymentsTable },
    )
    const audit = definePlugin(api.define([repository]), {})

    expect(() =>
      createBilling({
        database: database.adapter,
        plugins: [counting({ repository: bothRepositories }), audit],
      }),
    ).toThrow(refusal('REPOSITORY_INVALID'))
  })

  test('types the code of both ORM without any annotation', () => {
    paymentsRepository.drizzle(({ columns }) => {
      // @ts-expect-error Colonne inconnue.
      expect(columns.payments.nope).toBeUndefined()
      return { countByOrder: () => Promise.resolve([]), total: () => Promise.resolve(0) }
    })
    paymentsRepository.prisma(({ db }) => {
      // @ts-expect-error Modèle inconnu.
      expect(db.nope).toBeUndefined()
      return { countByOrder: () => Promise.resolve([]), total: () => Promise.resolve(0) }
    })
  })

  test('is checked at compile time', () => {
    // @ts-expect-error Il manque `total`.
    paymentsRepository.prisma(() => ({ countByOrder: () => Promise.resolve([]) }))
    expect(paymentsRepository.name).toBe('repository')
  })
})
