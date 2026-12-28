/** Ce que `entitlements.list` répond, lu par les droits et par la fiche abonnement. */
import { z } from 'zod'

export const rights = z.object({
  rows: z.array(
    z.object({
      allocation: z.enum(['per-seat', 'per-seat-pooled', 'per-customer']).nullable(),
      allowed: z.boolean(),
      feature: z.string().nullable(),
      limit: z.number().nullable(),
      product: z.string(),
      used: z.number().nullable(),
      value: z.union([z.boolean(), z.number(), z.string()]).nullable(),
    }),
  ),
})
