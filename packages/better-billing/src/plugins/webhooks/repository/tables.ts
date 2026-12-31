import { z } from 'zod'
import { contract, field } from '../../../core/index.js'

export const webhooksApi = contract('webhooks', 1, { title: 'Webhooks' })

export const CALL_STATUSES = [
  'received',
  'verified',
  'processed',
  'failed',
  'rejected',
  'duplicate',
] as const

export const DISPATCH_STATUSES = ['pending', 'sent', 'failed'] as const

export const calls = webhooksApi.table(
  'billing_webhook_calls',
  {
    error: field.string().optional(),
    id: field.id(),
    /** L'appel lui-même, puis, une fois vérifié, le point et l'événement du service. */
    key: field.string(),
    path: field.string(),
    processedAt: field.timestamp().optional(),
    receivedAt: field.timestamp(),
    reply: field
      .json(
        z.object({
          body: z.string().optional(),
          contentType: z.string().optional(),
          statusCode: z.number(),
        }),
      )
      .optional(),
    request: field.json(
      z.object({
        body: z.string(),
        headers: z.record(z.string(), z.string()),
        method: z.string(),
        url: z.string(),
      }),
    ),
    status: field.enum(CALL_STATUSES),
    tries: field.integer(),
  },
  { indexes: [{ fields: ['key'], unique: true }, { fields: ['status'] }] },
)

export const destinations = webhooksApi.table('billing_webhook_destinations', {
  active: field.boolean(),
  createdAt: field.timestamp(),
  id: field.id(),
  url: field.string(),
})

export const destinationEvents = webhooksApi.table(
  'billing_webhook_destination_events',
  {
    destinationId: field.string({
      references: { field: 'id', model: 'billing_webhook_destinations' },
    }),
    eventType: field.string({ index: true }),
    id: field.id(),
  },
  { indexes: [{ fields: ['destinationId', 'eventType'], unique: true }] },
)

export const dispatches = webhooksApi.table(
  'billing_webhook_dispatches',
  {
    createdAt: field.timestamp(),
    destinationId: field.string({
      references: { field: 'id', model: 'billing_webhook_destinations' },
    }),
    eventId: field.string(),
    eventType: field.string(),
    id: field.id(),
    lastError: field.string().optional(),
    nextTryAt: field.timestamp(),
    payload: field.json(z.record(z.string(), z.unknown())),
    responseStatus: field.integer().optional(),
    sentAt: field.timestamp().optional(),
    status: field.enum(DISPATCH_STATUSES),
    tries: field.integer(),
  },
  {
    indexes: [{ fields: ['destinationId', 'eventId'], unique: true }, { fields: ['status'] }],
  },
)
