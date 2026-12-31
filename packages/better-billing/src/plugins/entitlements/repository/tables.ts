/** Les tables des droits. */
import { field } from '../../../core/index.js'
import { entitlementsApi } from '../contract/index.js'

export const seatPools = entitlementsApi.table('billing_seat_pools', {
  assignment: field.enum(['manual', 'automatic']),
  createdAt: field.timestamp({ index: true }),
  customer: field.ref({ index: true }),
  id: field.id(),
  reassignment: field.enum(['free', 'period-end']),
  /** La souscription dont viennent les places. */
  source: field.string({ unique: true }),
})

export const assignments = entitlementsApi.table('billing_assignments', {
  assignedAt: field.timestamp(),
  holder: field.ref(),
  /** Vidé à la libération : une personne n'occupe qu'une place d'un lot. */
  holderKey: field.string({ unique: true }).optional(),
  id: field.id(),
  poolId: field.string({
    index: true,
    references: { field: 'id', model: 'billing_seat_pools', onDelete: 'restrict' },
  }),
  releasedAt: field.timestamp().optional(),
  seat: field.integer(),
  /** Vidé à la libération : une place n'a qu'une personne. */
  seatKey: field.string({ unique: true }).optional(),
})

/** Les personnes que l'application veut voir assises, dans l'ordre donné. */
export const beneficiaries = entitlementsApi.table('billing_beneficiaries', {
  customer: field.ref({ index: true }),
  id: field.id(),
  key: field.string({ unique: true }),
  person: field.ref(),
  position: field.integer(),
  /** Retirée : sa place se libère dès que le plan le permet. */
  removedAt: field.timestamp().optional(),
})

export const grants = entitlementsApi.table('billing_grants', {
  /** Le début du terme : les fenêtres se comptent à partir de lui. */
  anchorAt: field.timestamp(),
  beneficiary: field.ref().optional(),
  createdAt: field.timestamp(),
  customer: field.ref({ index: true }),
  endsAt: field.timestamp().optional(),
  firstSeat: field.integer(),
  id: field.id(),
  poolId: field.string({ index: true }).optional(),
  seats: field.integer(),
  source: field.string({ index: true }),
  sourceKey: field.string({ unique: true }),
  startsAt: field.timestamp(),
})

export const grantValues = entitlementsApi.table('billing_grant_values', {
  allocation: field.enum(['per-seat', 'per-seat-pooled', 'per-customer']).optional(),
  beyondCurrency: field.string().optional(),
  beyondMinor: field.bigint().optional(),
  /** Absent : la ligne donne seulement accès au produit. */
  featureKey: field.string().optional(),
  grantId: field.string({
    index: true,
    references: { field: 'id', model: 'billing_grants', onDelete: 'restrict' },
  }),
  id: field.id(),
  productKey: field.string(),
  reset: field.enum(['day', 'week', 'month', 'year']).optional(),
  /** La longueur d'une fenêtre, en `reset` ; absente : 1. */
  resetCount: field.integer().optional(),
  type: field.enum(['boolean', 'capacity', 'consumable', 'value']).optional(),
  value: field.string().optional(),
})

export const counters = entitlementsApi.table('billing_counters', {
  counterKey: field.string({ unique: true }),
  feature: field.string(),
  id: field.id(),
  scope: field.string({ index: true }),
  used: field.bigint(),
})

export const consumptions = entitlementsApi.table('billing_consumptions', {
  amount: field.bigint(),
  /** La quantité demandée : un rejeu doit redire la même. */
  asked: field.bigint(),
  beneficiary: field.ref().optional(),
  /** La réclamation qui a facturé la part au-delà. */
  claimId: field.string({ index: true }).optional(),
  counterId: field.string(),
  currency: field.string().optional(),
  /** La part au-delà du quota, à facturer au prix `unitMinor`. */
  over: field.bigint().optional(),
  /** La souscription qui a donné le droit. */
  source: field.string({ index: true }).optional(),
  unitMinor: field.bigint().optional(),
  createdAt: field.timestamp({ index: true }),
  customer: field.ref({ index: true }),
  featureKey: field.string(),
  id: field.id(),
  lineKey: field.string({ unique: true }),
  operationKey: field.string({ index: true }),
  position: field.integer(),
  productKey: field.string(),
  status: field.enum(['reserved', 'used', 'released']),
  type: field.enum(['capacity', 'consumable']),
})
