/** Les tables des abonnements. */
import { field } from '../../../core/index.js'
import { subscriptionsApi } from '../contract/api.js'

const UNITS = ['day', 'week', 'month', 'year'] as const

const versionId = () =>
  field.string({
    index: true,
    references: { field: 'id', model: 'billing_plan_versions', onDelete: 'restrict' },
  })

export const plans = subscriptionsApi.table('billing_plans', {
  archivedAt: field.timestamp().optional(),
  createdAt: field.timestamp({ index: true }),
  id: field.id(),
  /** Le plan d'un nouveau client : un seul à la fois. */
  isDefault: field.boolean().optional(),
  name: field.string(),
  status: field.enum(['active', 'archived'], { index: true }),
  visibility: field.enum(['public', 'private'], { index: true }),
})

export const versions = subscriptionsApi.table(
  'billing_plan_versions',
  {
    amountMinor: field.bigint(),
    assignment: field.enum(['manual', 'automatic']),
    createdAt: field.timestamp(),
    currency: field.string(),
    everyCount: field.integer(),
    everyUnit: field.enum(UNITS),
    existingSubscribers: field.enum(['keep', 'move-at-renewal']),
    fallbackPlanId: field.string().optional(),
    id: field.id(),
    number: field.integer(),
    per: field.enum(['seat']).optional(),
    planId: field.string({
      index: true,
      references: { field: 'id', model: 'billing_plans', onDelete: 'restrict' },
    }),
    reassignment: field.enum(['free', 'period-end']),
    trialCount: field.integer().optional(),
    trialAtEnd: field.enum(['charge', 'end']).optional(),
    trialUnit: field.enum(['day', 'week', 'month']).optional(),
  },
  { indexes: [{ fields: ['planId', 'number'], unique: true }] },
)

/** Les durées en vente ; aucune ligne : un seul rythme. */
export const versionDurations = subscriptionsApi.table(
  'billing_plan_version_durations',
  {
    count: field.integer(),
    discountType: field.enum(['fixed', 'percentage']).optional(),
    /** Un montant, ou un pourcentage. */
    discountValue: field.bigint().optional(),
    id: field.id(),
    /** Les nombres d'échéances en vente, en JSON ; absent : une seule. */
    installments: field.string().optional(),
    planVersionId: versionId(),
  },
  { indexes: [{ fields: ['planVersionId', 'count'], unique: true }] },
)

export const versionProducts = subscriptionsApi.table(
  'billing_plan_version_products',
  { id: field.id(), planVersionId: versionId(), productKey: field.string() },
  { indexes: [{ fields: ['planVersionId', 'productKey'], unique: true }] },
)

export const versionFeatures = subscriptionsApi.table(
  'billing_plan_version_features',
  {
    allocation: field.enum(['per-seat', 'per-seat-pooled', 'per-customer']),
    /** Le prix d'une unité au-delà, dans la devise du plan. */
    beyondMinor: field.bigint().optional(),
    featureKey: field.string(),
    id: field.id(),
    planVersionId: versionId(),
    productKey: field.string(),
    reset: field.enum(UNITS).optional(),
    type: field.enum(['boolean', 'capacity', 'consumable', 'value']),
    /** Le nombre, le booléen ou le texte, en JSON. */
    value: field.string(),
  },
  { indexes: [{ fields: ['planVersionId', 'productKey', 'featureKey'], unique: true }] },
)

/** Les différences de l'essai ; `value` à `false` retire la feature. */
export const trialFeatures = subscriptionsApi.table(
  'billing_plan_trial_features',
  {
    allocation: field.enum(['per-seat', 'per-seat-pooled', 'per-customer']),
    featureKey: field.string(),
    id: field.id(),
    planVersionId: versionId(),
    productKey: field.string(),
    reset: field.enum(UNITS).optional(),
    type: field.enum(['boolean', 'capacity', 'consumable', 'value']),
    value: field.string(),
  },
  { indexes: [{ fields: ['planVersionId', 'productKey', 'featureKey'], unique: true }] },
)

/** Un essai par souscripteur et par plan. */
export const trials = subscriptionsApi.table('billing_trials', {
  createdAt: field.timestamp(),
  id: field.id(),
  key: field.string({ unique: true }),
  subscriptionId: field.string(),
})

export const subscriptionRows = subscriptionsApi.table('billing_subscriptions', {
  /** Le jour du mois que les périodes reprennent : 31 janvier, 28 février, 31 mars. */
  anchorDay: field.integer().optional(),
  cancelledAt: field.timestamp().optional(),
  /** L'engagement en cours : son crédit, ce qui est payé, son total. */
  commitmentCreditMinor: field.bigint().optional(),
  commitmentPaid: field.integer().optional(),
  commitmentPaidMinor: field.bigint().optional(),
  commitmentTotalMinor: field.bigint().optional(),
  createdAt: field.timestamp({ index: true }),
  duration: field.integer().optional(),
  id: field.id(),
  /** En combien d'échéances la durée se règle. */
  installments: field.integer().optional(),
  /** La règle de fin a été appliquée et rien n'a suivi. */
  endedAt: field.timestamp().optional(),
  /** La durée suivante, programmée. */
  nextDuration: field.integer().optional(),
  nextInstallments: field.integer().optional(),
  nextPlanId: field.string().optional(),
  nextVersionId: field.string().optional(),
  nextQuantity: field.integer().optional(),
  paidUntil: field.timestamp({ index: true }).optional(),
  planVersionId: versionId(),
  quantity: field.integer(),
  subscriber: field.ref({ index: true }),
})

export const periods = subscriptionsApi.table('billing_periods', {
  amountMinor: field.bigint(),
  /** La réclamation de dépassement qui a ouvert la période : une seule fois. */
  claimId: field.string({ unique: true }).optional(),
  commitmentCreditMinor: field.bigint().optional(),
  commitmentTotalMinor: field.bigint().optional(),
  createdAt: field.timestamp(),
  creditMinor: field.bigint(),
  currency: field.string(),
  discountMinor: field.bigint().optional(),
  duration: field.integer().optional(),
  /** L'identifiant de la souscription tant que la période est due : une seule à la fois. */
  dueKey: field.string({ unique: true }).optional(),
  endsAt: field.timestamp().optional(),
  id: field.id(),
  installmentCount: field.integer().optional(),
  installmentIndex: field.integer().optional(),
  kind: field.enum(['trial', 'first', 'renewal', 'seats', 'change', 'overage']),
  paymentReference: field.string().optional(),
  planVersionId: versionId(),
  quantity: field.integer(),
  startsAt: field.timestamp().optional(),
  status: field.enum(['due', 'paid', 'void']),
  subscriptionId: field.string({
    index: true,
    references: { field: 'id', model: 'billing_subscriptions', onDelete: 'restrict' },
  }),
})

export const offers = subscriptionsApi.table('billing_offers', {
  createdAt: field.timestamp({ index: true }),
  id: field.id(),
  planVersionId: versionId(),
  status: field.enum(['open', 'accepted', 'replaced', 'withdrawn']),
  subscriber: field.ref({ index: true }),
  subscriptionId: field.string().optional(),
  validUntil: field.timestamp(),
})
