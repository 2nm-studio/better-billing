/** Les tables des paiements. */
import { z } from 'zod'
import { field } from '../../../core/index.js'
import { paymentsApi } from '../contract/index.js'

const STATUSES = ['initiated', 'processing', 'succeeded', 'failed'] as const

export const payments = paymentsApi.table(
  'billing_payments',
  {
    amountMinor: field.bigint(),
    createdAt: field.timestamp(),
    currency: field.string(),
    decidedAt: field.timestamp().optional(),
    id: field.id(),
    payerId: field.string(),
    payerType: field.string(),
    status: field.enum(STATUSES, { index: true }),
    targetId: field.string(),
    targetType: field.string(),
  },
  {
    indexes: [{ fields: ['targetType', 'targetId'] }, { fields: ['payerType', 'payerId'] }],
  },
)

export const attempts = paymentsApi.table(
  'billing_payment_attempts',
  {
    createdAt: field.timestamp(),
    decidedAt: field.timestamp().optional(),
    id: field.id(),
    method: field.string().optional(),
    note: field.string().optional(),
    /** Le rang de la tentative : deux peuvent partager la même milliseconde. */
    position: field.integer(),
    paymentId: field.string({
      index: true,
      references: { field: 'id', model: 'billing_payments' },
    }),
    provider: field.string(),
    providerStatus: field.string(),
    reference: field.string().optional(),
    status: field.enum(STATUSES),
  },
  { indexes: [{ fields: ['provider'] }] },
)

/** L'historique : on y ajoute, on n'y modifie rien. */
export const transitions = paymentsApi.table('billing_payment_transitions', {
  at: field.timestamp(),
  attemptId: field.string({
    index: true,
    references: { field: 'id', model: 'billing_payment_attempts' },
  }),
  fromStatus: field.string().optional(),
  id: field.id(),
  note: field.string().optional(),
  position: field.integer(),
  status: field.enum(STATUSES),
  toStatus: field.string(),
})

/** Chaque appel entrant, authentique ou non, enregistré avant d'être lu. */
export const webhooks = paymentsApi.table(
  'billing_webhooks',
  {
    error: field.string().optional(),
    eventId: field.string().optional(),
    id: field.id(),
    processedAt: field.timestamp().optional(),
    provider: field.string(),
    receivedAt: field.timestamp(),
    reference: field.string().optional(),
    /** En JSON : un corps dépasse la taille d'une colonne de texte court. */
    request: field.json(
      z.object({
        body: z.string(),
        headers: z.record(z.string(), z.string()),
        method: z.string(),
        url: z.string(),
      }),
    ),
    status: field.enum(['received', 'rejected', 'processed', 'failed', 'duplicate']),
    tries: field.integer(),
  },
  { indexes: [{ fields: ['status'] }, { fields: ['provider'] }] },
)
