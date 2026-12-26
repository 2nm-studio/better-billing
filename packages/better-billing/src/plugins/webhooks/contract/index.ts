/** Ce que les autres plugins et l'application voient des webhooks. */
import { z } from 'zod'
import { CALL_STATUSES, DISPATCH_STATUSES, webhooksApi } from '../repository/tables.js'

export type { Dependency, Incoming, Parsed, Reply, Webhook, WebhookContext } from './definition.js'
export { defineWebhook } from './definition.js'

const page = {
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).default(0),
}
const events = z.array(z.string().min(1)).min(1)

export const destination = z.object({
  active: z.boolean(),
  events: z.array(z.string()),
  id: z.string(),
  url: z.string(),
})

/** La requête est déjà enregistrée et vérifiée : il reste à la traiter. */
export const receive = webhooksApi.command('receive', {
  title: 'Traiter un appel reçu',
  input: z.object({ callId: z.string() }),
  output: z.unknown(),
})

export const createDestination = webhooksApi.command('createDestination', {
  title: 'Enregistrer une destination',
  input: z.object({ events, url: z.url() }),
  output: destination,
})

export const updateDestination = webhooksApi.command('updateDestination', {
  title: 'Modifier une destination',
  input: z.object({
    active: z.boolean().optional(),
    destinationId: z.string(),
    events: events.optional(),
    url: z.url().optional(),
  }),
  output: destination,
})

export const removeDestination = webhooksApi.command('removeDestination', {
  title: 'Supprimer une destination',
  input: z.object({ destinationId: z.string() }),
  output: z.object({ removed: z.boolean() }),
})

export const listDestinations = webhooksApi.query('listDestinations', {
  title: 'Lister les destinations',
  input: z.object(page),
  output: z.array(destination),
})

export const listEventTypes = webhooksApi.query('listEventTypes', {
  title: 'Lister les événements envoyables',
  input: z.object({}),
  output: z.array(
    z.object({
      plugin: z.string(),
      title: z.string().nullable(),
      type: z.string(),
      version: z.number(),
    }),
  ),
})

export const listAddresses = webhooksApi.query('listAddresses', {
  title: 'Lister les adresses de réception',
  input: z.object({ id: z.string().optional() }),
  output: z.array(
    z.object({ id: z.string(), path: z.string(), title: z.string(), url: z.string().nullable() }),
  ),
})

export const listCalls = webhooksApi.query('listCalls', {
  title: 'Lister les appels reçus',
  input: z.object({ ...page, status: z.enum(CALL_STATUSES).optional() }),
  output: z.array(
    z.object({
      error: z.string().nullable(),
      id: z.string(),
      path: z.string(),
      receivedAt: z.string(),
      status: z.enum(CALL_STATUSES),
      tries: z.number(),
    }),
  ),
})

export const listDispatches = webhooksApi.query('listDispatches', {
  title: 'Lister les envois',
  input: z.object({
    ...page,
    destinationId: z.string().optional(),
    status: z.enum(DISPATCH_STATUSES).optional(),
  }),
  output: z.array(
    z.object({
      destinationId: z.string(),
      eventType: z.string(),
      id: z.string(),
      lastError: z.string().nullable(),
      responseStatus: z.number().nullable(),
      status: z.enum(DISPATCH_STATUSES),
      tries: z.number(),
    }),
  ),
})

/** Interne : un envoi est noté, il reste à le faire partir. */
export const DispatchRequested = webhooksApi.event('DispatchRequested', {
  title: 'Envoi demandé',
  data: z.object({ dispatchId: z.string() }),
  type: 'billing.webhook.dispatch_requested',
  version: 1,
})

export const contract = webhooksApi.define([
  receive,
  createDestination,
  updateDestination,
  removeDestination,
  listDestinations,
  listEventTypes,
  listAddresses,
  listCalls,
  listDispatches,
  DispatchRequested,
])
