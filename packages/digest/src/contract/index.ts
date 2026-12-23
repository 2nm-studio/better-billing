import { contract, field } from '@2nm-studio/better-billing-core'
import { z } from 'zod'

const digestApi = contract('digest', 1)

export const entries = digestApi.table('digest_entries', { id: field.id(), note: field.string() })

const nothing = z.object({})
const noted = z.object({ note: z.string(), times: z.number().int() }).nullable()

export const summary = digestApi.query('summary', { input: nothing, output: z.string() })
export const mostNoted = digestApi.query('mostNoted', { input: nothing, output: noted })

/** Ce que `ctx.db` ne sait pas faire : compter par texte. */
export const digestRepository = digestApi.repository(
  { mostNoted: { input: nothing, output: noted } },
  { entries },
)

export const digestContract = digestApi.define([summary, mostNoted, digestRepository])
