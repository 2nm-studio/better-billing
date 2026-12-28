/** Plans, offres et abonnements. */
import { z } from 'zod'
import type { Reading, Row } from '../context.js'
import { major, read, readAll, ref } from '../context.js'
import { rights } from './rights.js'

export const UNIT = { day: 'Jour', month: 'Mois', week: 'Semaine', year: 'Année' } as const
export const ALLOCATION = {
  'per-customer': 'Par client',
  'per-seat': 'Par place',
  'per-seat-pooled': 'Places mises en commun',
} as const
const OFFER_STATE = {
  accepted: 'Acceptée',
  expired: 'Expirée',
  open: 'Ouverte',
  replaced: 'Remplacée',
  withdrawn: 'Retirée',
} as const
const SUBSCRIPTION_STATE = {
  active: 'Actif',
  expired: 'Expiré',
  pending: 'En attente',
  trialing: 'Essai',
} as const

const unit = z.enum(['day', 'week', 'month', 'year'])
const money = z.object({ amountMinor: z.number(), currency: z.string() })
const durationSold = z.object({
  count: z.number(),
  discount: z
    .discriminatedUnion('type', [
      z.object({ amountMinor: z.number(), type: z.literal('fixed') }),
      z.object({ percent: z.number(), type: z.literal('percentage') }),
    ])
    .nullable(),
  installments: z.array(z.number()),
  totalMinor: z.number(),
})

const plan = z.object({
  durations: z.array(durationSold),
  every: z.object({ count: z.number(), unit }),
  name: z.string(),
  number: z.number(),
  per: z.literal('seat').nullable(),
  planId: z.string(),
  planStatus: z.enum(['active', 'archived']),
  planVersionId: z.string(),
  price: money,
  products: z.array(
    z.object({
      includes: z.record(
        z.string(),
        z.object({
          allocation: z.enum(['per-seat', 'per-seat-pooled', 'per-customer']),
          reset: unit.nullable(),
          value: z.union([z.boolean(), z.number(), z.string()]),
        }),
      ),
      key: z.string(),
    }),
  ),
  visibility: z.enum(['public', 'private']),
})
type Plan = z.output<typeof plan>
const offer = z.object({
  id: z.string(),
  plan,
  status: z.enum(['open', 'accepted', 'replaced', 'withdrawn', 'expired']),
  subscriber: ref,
  validUntil: z.string(),
})
const period = z.object({
  amount: money,
  discountMinor: z.number(),
  duration: z.number(),
  installment: z.object({ index: z.number(), of: z.number() }).nullable(),
  endsAt: z.string().nullable(),
  id: z.string(),
  kind: z.string(),
  startsAt: z.string().nullable(),
  status: z.enum(['due', 'paid', 'void']),
})
const subscription = z.object({
  commitment: z.object({ of: z.number(), paid: z.number(), remainingMinor: z.number() }).nullable(),
  cancelledAt: z.string().nullable(),
  duePeriod: period.nullable(),
  duration: z.number(),
  id: z.string(),
  overagesDue: z.array(period),
  paidUntil: z.string().nullable(),
  planVersionId: z.string(),
  quantity: z.number(),
  status: z.enum(['pending', 'trialing', 'active', 'expired']),
  subscriber: ref,
})

export const planLabel = ({ name, number }: { name: string; number: number }): string =>
  `${name} · ${number}`

const rightsOf = ({ products }: Plan) =>
  products.flatMap(({ includes, key }) => [
    { Clé: key },
    ...Object.entries(includes).map(([feature, { allocation, reset, value }]) => ({
      Clé: key,
      Fonctionnalité: feature,
      Valeur: value,
      Partage: ALLOCATION[allocation],
      ...(reset && { 'Remise à zéro': UNIT[reset] }),
    })),
  ])

const durationRows = ({ durations, price: { currency } }: Plan) =>
  durations.map(({ count, discount, installments, totalMinor }) => ({
    Durée: count,
    ...(installments.some((of) => of > 1) && { Échéances: installments.join(', ') }),
    ...(discount && {
      'Type de remise': discount.type === 'fixed' ? 'Montant' : 'Pourcentage',
      'Valeur de remise':
        discount.type === 'fixed' ? major(discount.amountMinor, currency) : discount.percent,
    }),
    Total: major(totalMinor, currency),
  }))

const termsOf = (one: Plan) => ({
  Durées: durationRows(one),
  Prix: major(one.price.amountMinor, one.price.currency),
  Devise: one.price.currency,
  Rythme: UNIT[one.every.unit],
  Fréquence: one.every.count,
  Produits: rightsOf(one),
})

const pageOf = <Item extends z.ZodType>(item: Item) => z.object({ rows: z.array(item) })

const everyRow = async <Item extends z.ZodType>(reading: Reading, operation: string, item: Item) =>
  await readAll<z.output<Item>>(
    async (input) =>
      (await read(reading, operation, input, pageOf(item)))?.rows as z.output<Item>[] | undefined,
  )

export const plansOf = async (reading: Reading) => {
  const [found, offered] = await Promise.all([
    everyRow(reading, 'subscriptions.listPlans', plan),
    everyRow(reading, 'subscriptions.listOffers', offer),
  ])
  // Une offre écrit son propre plan, au même nom : il se lit dans les offres, pas au catalogue.
  const own = new Set(offered.map((one) => one.plan.planId))
  return found.filter(({ planId }) => !own.has(planId))
}

export const planRow = (one: Plan): Row => ({
  Nom: one.name,
  Version: one.number,
  ...termsOf(one),
  Visibilité: one.visibility === 'public' ? 'Public' : 'Privé',
  'Par place': one.per ? 'Oui' : 'Non',
  État: one.planStatus === 'active' ? 'Actif' : 'Archivé',
  _: { id: one.planVersionId, key: one.planId },
})

export const offersOf = async (reading: Reading): Promise<readonly Row[]> => {
  const found = await everyRow(reading, 'subscriptions.listOffers', offer)
  return found.map((one) => ({
    Plan: planLabel(one.plan),
    Client: reading.nameOf(one.subscriber),
    ...termsOf(one.plan),
    Validité: one.validUntil.slice(0, 10),
    État: OFFER_STATE[one.status],
    _: { id: one.id, ref: one.subscriber },
  }))
}

const periodRow = (one: z.output<typeof period>) => ({
  Période: one.kind,
  État: one.status === 'paid' ? 'Payée' : 'Due',
  Montant: major(one.amount.amountMinor, one.amount.currency),
  Durée: one.duration,
  ...(one.installment && {
    Échéance: `${one.installment.index} sur ${one.installment.of}`,
  }),
  Remise: major(one.discountMinor, one.amount.currency),
  Devise: one.amount.currency,
  Début: one.startsAt?.slice(0, 10),
  Fin: one.endsAt?.slice(0, 10),
})

export const subscriptionsOf = async (
  reading: Reading,
  plans: readonly Plan[],
): Promise<readonly Row[]> => {
  const found = await everyRow(reading, 'subscriptions.list', subscription)
  const versions = new Map(plans.map((one) => [one.planVersionId, one]))
  return await Promise.all(
    found.map(async (one) => {
      // Une version ancienne n'est plus dans la liste des plans : elle se lit à part.
      const version =
        versions.get(one.planVersionId) ??
        (await read(
          reading,
          'subscriptions.getPlanVersion',
          { planVersionId: one.planVersionId },
          plan.nullable(),
        ))
      const client = reading.nameOf(one.subscriber)
      // Ce que cet abonnement donne, et lui seul.
      const held = await read(
        reading,
        'entitlements.list',
        { beneficiary: one.subscriber, customer: one.subscriber, subscriptionId: one.id },
        rights,
      )
      const due = [...(one.duePeriod ? [one.duePeriod] : []), ...one.overagesDue]
      return {
        Abonnement: `${version?.name ?? 'Plan'} · ${client}`,
        Client: client,
        Version: version ? planLabel(version) : '',
        Quantité: one.quantity,
        Durée: one.duration,
        ...(one.commitment && {
          Échéances: `${one.commitment.paid} sur ${one.commitment.of}`,
        }),
        'Payé jusqu’au': one.paidUntil?.slice(0, 10),
        Résiliation: one.cancelledAt?.slice(0, 10),
        État: SUBSCRIPTION_STATE[one.status],
        Périodes: due.map(periodRow),
        ...(held && {
          Droits: held.rows
            .filter(({ allowed }) => allowed)
            .map((right) => ({
              Fonctionnalité: right.feature ?? undefined,
              Produit: right.product,
              Utilisé: right.used ?? undefined,
              Valeur: right.limit ?? right.value ?? true,
            })),
        }),
        _: { id: one.id, periodId: due[0]?.id, ref: one.subscriber },
      }
    }),
  )
}
