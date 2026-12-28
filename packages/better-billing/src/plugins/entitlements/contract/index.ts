/** Les pièces publiques des droits : ce qu'un client peut faire, et ce qu'il a consommé. */
import { z } from 'zod'
import { contract } from '../../../core/index.js'
import { allocation, featureType, includedValue } from '../../catalog/contract/index.js'

export const entitlementsApi = contract('entitlements', 1, {
  title: 'Droits',
  description: 'Ce que chacun peut faire, et ce qu’il a consommé.',
  tags: {
    usage: { title: 'Droits et consommation' },
    seats: { title: 'Places' },
    grants: { title: 'Attributions' },
  },
})

const text = z.string().min(1)
export const ref = z.object({ id: text, type: text })
const whole = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
const status = z.enum(['reserved', 'used', 'released'])

/** Qui paie et qui utilise : le client qui agit pour lui-même se nomme aux deux places. */
const holder = { beneficiary: ref, customer: ref }
/** Sans `subscriptionId`, tous les abonnements du client s'additionnent. */
const scoped = { ...holder, subscriptionId: text.optional() }
const asked = z.object({ ...scoped, feature: text.optional(), product: text })
const taking = z.object({
  ...scoped,
  amount: whole.min(1),
  feature: text,
  operationKey: text,
  product: text,
})

/** `limit`, `used` et `remaining` sont `null` pour ce qui ne se compte pas. */
export const answer = z.object({
  allowed: z.boolean(),
  limit: z.number().nullable(),
  remaining: z.number().nullable(),
  used: z.number().nullable(),
  value: includedValue.nullable(),
})
export type Answer = z.infer<typeof answer>

export const right = answer.extend({
  allocation: allocation.nullable(),
  feature: z.string().nullable(),
  product: z.string(),
  type: featureType.nullable(),
})
export type Right = z.infer<typeof right>

export const operation = z.object({ amount: whole, operationKey: text, status })

export const seatPool = z.object({
  assignment: z.enum(['manual', 'automatic']),
  customer: ref,
  holders: z.array(z.object({ assignedAt: z.string(), beneficiary: ref, seat: z.number() })),
  id: text,
  products: z.array(z.string()),
  reassignment: z.enum(['free', 'period-end']),
  size: z.number(),
  subscriptionId: z.string(),
  used: z.number(),
})
export type SeatPool = z.infer<typeof seatPool>

export const consumption = z.object({
  amount: z.number(),
  at: z.string(),
  beneficiary: ref.nullable(),
  feature: z.string(),
  operationKey: z.string(),
  product: z.string(),
  status,
  /** `null` : un droit accordé à la main. */
  subscriptionId: z.string().nullable(),
})

export const check = entitlementsApi.query('check', {
  title: 'Vérifier un droit',
  tag: 'usage',
  input: asked,
  output: answer,
})
export const list = entitlementsApi.query('list', {
  title: 'Lister les droits',
  tag: 'usage',
  input: z.object(scoped),
  output: z.object({ rows: z.array(right) }),
})
export const listConsumptions = entitlementsApi.query('listConsumptions', {
  title: 'Lister les consommations',
  tag: 'usage',
  input: z.object({
    ...scoped,
    limit: z.number().int().min(1).max(100).default(50),
    offset: z.number().int().min(0).default(0),
  }),
  output: z.object({
    limit: z.number(),
    offset: z.number(),
    rows: z.array(consumption),
    total: z.number(),
  }),
})
export const listSeatPools = entitlementsApi.query('listSeatPools', {
  title: 'Lister les places',
  tag: 'seats',
  input: z.object({ customer: ref }),
  output: z.array(seatPool),
})

export const consume = entitlementsApi.command('consume', {
  title: 'Consommer',
  tag: 'usage',
  input: taking,
  output: operation,
})
export const record = entitlementsApi.command('record', {
  title: 'Noter une consommation faite',
  tag: 'usage',
  input: z.object({
    ...scoped,
    amount: z.number().int().min(1),
    feature: text,
    operationKey: text,
    product: text,
  }),
  output: z.object({ amount: z.number(), operationKey: z.string(), status: z.literal('used') }),
})

const money = z.object({ amountMinor: z.number(), currency: z.string() })

export const claimOverage = entitlementsApi.command('claimOverage', {
  effect: 'money',
  title: 'Réclamer les dépassements',
  tag: 'usage',
  input: z.object({ subscriptionId: text }),
  /** `null` : rien à facturer. */
  output: z.object({ amount: money.nullable() }),
})

export const OverageClaimed = entitlementsApi.event('OverageClaimed', {
  title: 'Dépassement réclamé',
  tag: 'usage',
  data: z.object({ amount: money, claimId: text, subscriptionId: text }),
  type: 'billing.entitlement.overage-claimed',
  version: 1,
})

export const reserve = entitlementsApi.command('reserve', {
  title: 'Réserver',
  tag: 'usage',
  input: taking,
  output: operation,
})
export const confirm = entitlementsApi.command('confirm', {
  title: 'Confirmer une réservation',
  tag: 'usage',
  input: z.object({ amount: whole, operationKey: text }),
  output: operation,
})
export const release = entitlementsApi.command('release', {
  title: 'Libérer une réservation',
  tag: 'usage',
  input: z.object({ operationKey: text }),
  output: operation,
})

const seat = z.object({ beneficiary: ref, poolId: text })
export const assignSeat = entitlementsApi.command('assignSeat', {
  title: 'Attribuer une place',
  tag: 'seats',
  input: seat,
  output: seatPool,
})
export const releaseSeat = entitlementsApi.command('releaseSeat', {
  title: 'Libérer une place',
  tag: 'seats',
  input: seat,
  output: seatPool,
})
const one = z.object({ beneficiary: ref, customer: ref })
const many = z.object({ beneficiaries: z.array(ref).min(1).max(1000), customer: ref })
/** `waiting` : pas de place pour l'instant, la liste les garde. */
const set = z.object({ seated: z.array(ref), waiting: z.array(ref) })
/** `locked` : retirées de la liste, mais assises jusqu'à la fin de la période. */
const removed = z.object({ locked: z.array(ref) })

export const setBeneficiaries = entitlementsApi.command('setBeneficiaries', {
  title: 'Ajouter des bénéficiaires',
  tag: 'seats',
  input: many,
  output: set,
})
export const setBeneficiary = entitlementsApi.command('setBeneficiary', {
  title: 'Ajouter un bénéficiaire',
  tag: 'seats',
  input: one,
  output: set,
})
export const removeBeneficiaries = entitlementsApi.command('removeBeneficiaries', {
  title: 'Retirer des bénéficiaires',
  tag: 'seats',
  input: many,
  output: removed,
})
export const removeBeneficiary = entitlementsApi.command('removeBeneficiary', {
  title: 'Retirer un bénéficiaire',
  tag: 'seats',
  input: one,
  output: removed,
})

const granted = z.object({ grantId: text })
export const grant = entitlementsApi.command('grant', {
  title: 'Accorder un droit',
  tag: 'grants',
  input: z.object({
    beneficiary: ref.optional(),
    customer: ref,
    endsAt: z.iso.datetime({ offset: true }).optional(),
    feature: text.optional(),
    /** Rejouer le même `key` ne donne rien de plus. */
    key: text,
    product: text,
    value: includedValue.optional(),
  }),
  output: granted,
})
export const revoke = entitlementsApi.command('revoke', {
  title: 'Retirer un droit',
  tag: 'grants',
  input: granted,
  output: granted,
})
