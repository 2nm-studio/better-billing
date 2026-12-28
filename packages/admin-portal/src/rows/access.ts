/** Droits, places et consommations : lus client par client, l'annuaire les donne. */
import { z } from 'zod'
import type { Reading, Ref, Row } from '../context.js'
import { read, readAll, ref } from '../context.js'
import { ALLOCATION } from './subscriptions.js'

const rights = z.object({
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
const pools = z.array(
  z.object({
    assignment: z.enum(['manual', 'automatic']),
    holders: z.array(z.object({ assignedAt: z.string(), beneficiary: ref, seat: z.number() })),
    id: z.string(),
    products: z.array(z.string()),
    reassignment: z.enum(['free', 'period-end']),
    size: z.number(),
    used: z.number(),
  }),
)
const consumptions = z.object({
  rows: z.array(
    z.object({
      amount: z.number(),
      at: z.string(),
      beneficiary: ref.nullable(),
      feature: z.string(),
      operationKey: z.string(),
      product: z.string(),
      status: z.enum(['reserved', 'used', 'released']),
    }),
  ),
})
const USAGE = { released: 'Libérée', reserved: 'Réservée', used: 'Utilisée' } as const

/** Quelques clients à la fois : l'annuaire peut en compter des milliers. */
const BATCH = 20
const inBatches = async <Item, Out>(
  items: readonly Item[],
  work: (item: Item) => Promise<Out>,
): Promise<readonly Out[]> => {
  if (items.length === 0) {
    return []
  }
  const done = await Promise.all(items.slice(0, BATCH).map(work))
  return [...done, ...(await inBatches(items.slice(BATCH), work))]
}

export const accessOf = async (reading: Reading, customers: readonly Ref[]) => {
  const found = await inBatches(customers, async (customer) => {
    const [held, seats, used] = await Promise.all([
      read(reading, 'entitlements.list', { beneficiary: customer, customer }, rights),
      read(reading, 'entitlements.listSeatPools', { customer }, pools),
      readAll(
        async (input) =>
          (
            await read(
              reading,
              'entitlements.listConsumptions',
              { ...input, beneficiary: customer, customer },
              consumptions,
            )
          )?.rows,
      ),
    ])
    const client = reading.nameOf(customer)
    const _ = { ref: customer }
    return {
      consommations: used.map(
        (one): Row => ({
          Client: client,
          Produit: one.product,
          Fonctionnalité: one.feature,
          Quantité: one.amount,
          État: USAGE[one.status],
          Date: one.at.slice(0, 10),
          Bénéficiaire: one.beneficiary ? reading.nameOf(one.beneficiary) : client,
          _: { ..._, key: one.operationKey },
        }),
      ),
      droits: (held?.rows ?? [])
        .filter(({ allowed }) => allowed)
        .map(
          (one): Row => ({
            Client: client,
            Produit: one.product,
            Fonctionnalité: one.feature ?? undefined,
            Valeur: one.limit ?? one.value ?? true,
            Utilisé: one.used ?? undefined,
            Partage: one.allocation ? ALLOCATION[one.allocation] : undefined,
            État: 'Actif',
            _,
          }),
        ),
      places: (seats ?? []).map(
        (one): Row => ({
          Client: client,
          Produits: one.products.join(', '),
          Capacité: one.size,
          Utilisées: one.used,
          Attribution: one.assignment === 'manual' ? 'Manuelle' : 'Automatique',
          Réattribution: one.reassignment === 'free' ? 'Libre' : 'Fin de période',
          Titulaires: one.holders.map((holder) => ({
            Bénéficiaire: reading.nameOf(holder.beneficiary),
            Place: holder.seat,
            Date: holder.assignedAt.slice(0, 10),
          })),
          _: { ..._, id: one.id },
        }),
      ),
    }
  })
  return {
    consommations: found.flatMap(({ consommations }) => consommations),
    droits: found.flatMap(({ droits }) => droits),
    places: found.flatMap(({ places }) => places),
  }
}
