/** Le journal sur un serveur : PostgreSQL, ou MySQL avec `MYSQL_URL`. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api'
import type { PgTable } from 'drizzle-orm/pg-core'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { drizzleAdapter, drizzleSchema } from '../../src/adapters/drizzle.js'
import type { DatabaseAdapter } from '../../src/core/index.js'
import { createBilling } from '../../src/core/index.js'
import { auditor } from '../../src/plugins/auditor/index.js'
import { bruno, claire, invoicing, policy } from '../authorization-fixtures.js'
import { openServer } from '../database-fixtures.js'
import { openMysql } from '../mysql-fixtures.js'

const options = { authorize: policy, plugins: [invoicing(), auditor()] }

const openPostgres = async () => {
  const folder = mkdtempSync(fileURLToPath(new URL('.generated-', import.meta.url)))
  try {
    const path = join(folder, 'schema.ts')
    writeFileSync(path, drizzleSchema(options, { provider: 'pg' }))
    const schema: Record<string, PgTable> = await import(
      /* @vite-ignore */ pathToFileURL(path).href
    )
    const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema))
    const { close, orm } = await openServer(statements.join('\n'))
    return { adapter: drizzleAdapter(orm(), { provider: 'pg', schema }), close }
  } finally {
    rmSync(folder, { force: true, recursive: true })
  }
}

const compose = (database: DatabaseAdapter) => createBilling({ ...options, database })

describe('the audit journal on a server', () => {
  let database: { adapter: DatabaseAdapter; close: () => Promise<void> }
  let billing: ReturnType<typeof compose>

  beforeAll(async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    database = process.env.MYSQL_URL ? await openMysql(options, false) : await openPostgres()
    billing = compose(database.adapter)
  }, 60_000)
  afterAll(async () => {
    await database.close()
  })

  it('keeps done and refused actions, with their metadata, within a period', async () => {
    const id = await billing.invoicing.create('awa')
    await billing.$as(claire, { metadata: { requestId: 'r-1' } }).invoicing.void(id)
    await expect(billing.$as(bruno).invoicing.void(id)).rejects.toThrow('ACCESS_DENIED')

    const entries = await billing.auditor.list({
      from: '2000-01-01T00:00:00.000Z',
      operation: 'invoicing.void',
      targetId: id,
    })
    expect(entries).toMatchObject([{ actorId: 'claire', metadata: { requestId: 'r-1' } }])
    await expect(billing.auditor.list({ outcome: 'refused' })).resolves.toMatchObject([
      { actorId: 'bruno', errorCode: 'refused', operation: 'invoicing.void' },
    ])
  })

  it('writes every entry of simultaneous actions', async () => {
    const before = await billing.auditor.list({ operation: 'invoicing.create' })
    await Promise.all(Array.from({ length: 8 }, () => billing.invoicing.create('awa')))

    await expect(billing.auditor.list({ operation: 'invoicing.create' })).resolves.toHaveLength(
      before.length + 8,
    )
  })
})
