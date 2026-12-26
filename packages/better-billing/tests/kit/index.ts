import type { Policy, PolicyRequest, Ref } from '../../src/core/index.js'
/**
 * Le banc de test des plugins : une application composée, avec une base
 * PostgreSQL neuve en mémoire. La base et le cœur sont les vrais.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api'
import type { PgTable } from 'drizzle-orm/pg-core'
import { drizzle } from 'drizzle-orm/pglite'
import { drizzleAdapter, drizzleSchema } from '../../src/adapters/drizzle.js'
import type { Billing } from '../../src/core/create-billing.js'
import type { BillingOptions } from '../../src/core/database/options.js'
import type { AdvancedOptions, Plugin } from '../../src/core/index.js'
import { createBilling } from '../../src/core/index.js'

export interface TestClock {
  /** Déplace l'instant présent. Rien ne se déclenche tout seul. */
  readonly set: (instant: string) => void
  (): Date
}

const parse = (instant: string): number => {
  const time = Date.parse(instant)
  if (Number.isNaN(time)) {
    throw new Error(`testClock: ${instant} is not a date`)
  }
  return time
}

export const testClock = (start: string): TestClock => {
  let time = parse(start)
  return Object.assign(() => new Date(time), {
    set: (instant: string) => {
      time = parse(instant)
    },
  })
}

export interface TestEvent {
  readonly data: unknown
  readonly source: string
  readonly subject: string | null
  readonly time: string
  readonly type: string
}

export interface Kit<Application> {
  readonly billing: Application
  readonly close: () => Promise<void>
  /** Les événements écrits, dans l'ordre. */
  readonly events: () => Promise<readonly TestEvent[]>
}

export interface KitOptions<Plugins extends readonly Plugin[]> {
  readonly advanced?: Omit<AdvancedOptions, 'clock'>
  readonly basePath?: string
  readonly clock?: () => Date
  readonly fallback?: BillingOptions['fallback']
  readonly plugins: Plugins
  readonly policies?: BillingOptions['policies']
  readonly publicUrl?: string | undefined
}

/** Le schéma généré est écrit puis importé : le banc suit le vrai chemin. */
const schemaOf = async (source: string): Promise<Record<string, PgTable>> => {
  const folder = mkdtempSync(fileURLToPath(new URL('.generated-', import.meta.url)))
  try {
    const path = join(folder, 'schema.ts')
    writeFileSync(path, source)
    return await import(/* @vite-ignore */ pathToFileURL(path).href)
  } finally {
    rmSync(folder, { force: true, recursive: true })
  }
}

export function testBilling<const Plugins extends readonly Plugin[]>(
  options: KitOptions<Plugins>,
): Promise<Kit<Billing<Plugins>>>
export async function testBilling({
  advanced,
  basePath,
  publicUrl,
  clock,
  fallback,
  plugins,
  policies,
}: KitOptions<readonly (Plugin & { readonly needs?: never })[]>): Promise<Kit<object>> {
  const settings = {
    advanced: { ...advanced, clock },
    basePath,
    fallback,
    plugins,
    policies,
    publicUrl,
  }
  const schema = await schemaOf(drizzleSchema(settings, { provider: 'pg' }))
  const client = new PGlite()
  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema))
  await client.exec(statements.join('\n'))
  const billing = createBilling({
    ...settings,
    database: drizzleAdapter(drizzle(client, { schema }), { provider: 'pg', schema }),
  })

  const events = async () => {
    if (!('billing_events' in schema)) {
      return []
    }
    const { rows } = await client.query<Omit<TestEvent, 'data'> & { readonly data: string }>(
      'select data, source, subject, time, type from billing_events order by position',
    )
    return rows.map((row) => {
      const data: unknown = JSON.parse(row.data)
      return { ...row, data }
    })
  }

  return { billing, close: async () => await client.close(), events }
}

const PARTIES = ['subscriber', 'customer', 'beneficiary', 'recipient', 'issuer', 'payer'] as const

type Named = Partial<Record<(typeof PARTIES)[number], { readonly ref?: Ref } & Partial<Ref>>>

/** Ceux que nomme l'entrée ou, à défaut, l'objet visé. */
export const partiesOf = async ({ input, resource }: PolicyRequest): Promise<readonly Ref[]> => {
  const named = (value: Named | null): Ref[] =>
    PARTIES.flatMap((party) => {
      const found = value?.[party]
      const ref = found?.ref ?? found
      return ref?.id && ref.type ? [{ id: ref.id, type: ref.type }] : []
    })
  const asked = named(typeof input === 'object' ? input : null)
  return asked.length > 0 ? asked : named(await resource<Named>())
}

/** Une personne n'agit que sur ce qui ne concerne qu'elle. */
export const isMine: Policy = async (request) => {
  const parties = await partiesOf(request)
  const { id, type } = request.caller
  return parties.length > 0 && parties.every((ref) => ref.id === id && ref.type === type)
}
