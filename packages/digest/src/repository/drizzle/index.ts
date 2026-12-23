import type {} from '@2nm-studio/better-billing-core/adapters/drizzle'
import { asc, count, desc } from 'drizzle-orm'
import { digestRepository } from '../../contract/index.js'

export const drizzleDigest = digestRepository.drizzle(({ db, tables, columns }) => ({
  mostNoted: async () => {
    const { note } = columns.entries
    const [top] = await db
      .select({ note, times: count() })
      .from(tables.entries)
      .groupBy(note)
      .orderBy(desc(count()), asc(note))
      .limit(1)
    return top ? { note: String(top.note), times: Number(top.times) } : null
  },
}))
