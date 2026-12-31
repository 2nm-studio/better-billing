/** Les adresses à donner aux prestataires, les destinations et les envois. */
import { z } from 'zod'
import type { Reading, Row } from '../context.js'
import { read, readAll } from '../context.js'

const addresses = z.array(
  z.object({ id: z.string(), path: z.string(), title: z.string(), url: z.string().nullable() }),
)
const destinations = z.array(
  z.object({
    active: z.boolean(),
    events: z.array(z.string()),
    id: z.string(),
    url: z.string(),
  }),
)
const dispatches = z.array(
  z.object({
    destinationId: z.string(),
    eventType: z.string(),
    id: z.string(),
    lastError: z.string().nullable(),
    responseStatus: z.number().nullable(),
    status: z.enum(['pending', 'sent', 'failed']),
    tries: z.number(),
  }),
)
const eventTypes = z.array(z.object({ title: z.string().nullable(), type: z.string() }))

const DISPATCH_STATE = { failed: 'Échoué', pending: 'En attente', sent: 'Envoyé' } as const

export const webhooksOf = async (reading: Reading) => {
  const [points, saved, sent, types] = await Promise.all([
    read(reading, 'webhooks.listAddresses', {}, addresses),
    readAll((input) => read(reading, 'webhooks.listDestinations', input, destinations)),
    readAll((input) => read(reading, 'webhooks.listDispatches', input, dispatches)),
    read(reading, 'webhooks.listEventTypes', {}, eventTypes),
  ])
  const titles = new Map(types?.map(({ title, type }) => [type, title ?? type]))
  const urls = new Map(saved.map(({ id, url }) => [id, url]))
  return {
    adresses: (points ?? []).map(
      // Sans `publicUrl`, seul le chemin est connu.
      (one): Row => ({ Prestataire: one.title, Adresse: one.url ?? one.path }),
    ),
    destinations: saved.map(
      (one): Row => ({
        Adresse: one.url,
        Événements: one.events.map((type) => titles.get(type) ?? type).join(', '),
        État: one.active ? 'Active' : 'Désactivée',
        _: { events: one.events, id: one.id },
      }),
    ),
    envois: sent.map(
      (one): Row => ({
        Événement: titles.get(one.eventType) ?? one.eventType,
        Destination: urls.get(one.destinationId) ?? 'Supprimée',
        État: DISPATCH_STATE[one.status],
        Essais: one.tries,
        Réponse: one.responseStatus ?? undefined,
        Erreur: one.lastError ?? undefined,
        _: { id: one.id },
      }),
    ),
    eventTypes: (types ?? []).map(({ title, type }) => ({ title: title ?? type, type })),
  }
}
