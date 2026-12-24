// L'application de la page Notifications : sa propre base, avec le schéma généré.
import { createBilling } from '@2nm-studio/better-billing'
import { drizzleAdapter } from '@2nm-studio/better-billing/adapters/drizzle'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { clock } from '../composition/clock.js'
import { plugins } from './application.js'
import { ddl } from './ddl.js'
import * as schema from './schema.js'

const client = new PGlite()
await client.exec(ddl)

export const billing = createBilling({
  advanced: { clock },
  database: drizzleAdapter(drizzle(client, { schema }), { provider: 'pg', schema }),
  plugins,
})
