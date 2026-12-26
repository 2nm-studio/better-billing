/** Recevoir les appels des services extérieurs, leur envoyer vos événements. */
import type {
  Context,
  EventDefinition,
  Listener,
  MountOptions,
  QueryContext,
  SchemaOptions,
} from '../../core/index.js'
import { BillingError, definePlugin, on } from '../../core/index.js'
import type { Webhook } from './contract/definition.js'
import { contract, DispatchRequested } from './contract/index.js'
import * as destinations from './internal/destinations.js'
import { accept, process, retryCalls } from './internal/receive.js'
import type { Sender } from './internal/send.js'
import { deliver, plan, retryDispatches } from './internal/send.js'
import {
  calls,
  destinationEvents,
  destinations as destinationsTable,
  dispatches,
} from './repository/tables.js'

export type WebhooksOptions<Receives extends readonly Webhook[]> = MountOptions & {
  /** Ouvre `http` et les adresses locales, pour le développement. */
  readonly allowInsecureUrls?: boolean | undefined
  readonly fetch?: Sender['fetch'] | undefined
  /** Les points de réception. */
  readonly receives?: Receives | undefined
  /** Obligatoire dès que `sends` n'est pas vide. */
  readonly secret?: Sender['secret'] | undefined
  /** Les événements que les destinations peuvent choisir. */
  readonly sends?: readonly EventDefinition[] | undefined
}

const MANAGE = { action: 'webhooks.manage' } as const
const READ = { action: 'webhooks.read' } as const

const usedBy = <const Receives extends readonly Webhook[]>(
  receives: Receives,
): readonly Receives[number]['uses'][number][] => [
  ...new Set(receives.flatMap((one): readonly Receives[number]['uses'][number][] => one.uses)),
]

const byPath = (receives: readonly Webhook[]): ReadonlyMap<string, Webhook> => {
  const found = new Map(receives.map((one) => [one.path, one]))
  if (found.size !== receives.length) {
    throw new BillingError('WEBHOOK_INVALID', 'two webhooks have the same path')
  }
  return found
}

const listCalls = async (
  ctx: QueryContext,
  {
    limit,
    offset,
    status,
  }: { limit: number; offset: number; status?: Parameters<typeof rowsOf>[1] },
) => await rowsOf(ctx, status, limit, offset)

const rowsOf = async (
  ctx: QueryContext,
  status: 'received' | 'verified' | 'processed' | 'failed' | 'rejected' | 'duplicate' | undefined,
  limit: number,
  offset: number,
) => {
  const rows = await ctx.db.list(calls, {
    limit,
    offset,
    sortBy: { direction: 'desc', field: 'receivedAt' },
    where: { ...(status && { status }) },
  })
  return rows.map(({ error, id, path, receivedAt, status: state, tries }) => ({
    error,
    id,
    path,
    receivedAt,
    status: state,
    tries,
  }))
}

export const webhooks = <
  const Receives extends readonly Webhook[] = readonly [],
  const Schema extends SchemaOptions = Record<never, never>,
>({
  schema,
  allowInsecureUrls = false,
  basePath,
  fetch: send,
  receives,
  relativePath,
  secret,
  sends = [],
}: WebhooksOptions<Receives> & {
  readonly schema?: Schema | undefined
} = {}) => {
  const points = byPath(receives ?? [])
  const rules = { allowInsecureUrls, sendable: new Set(sends.map(({ type }) => type)) }
  if (sends.length > 0 && !secret) {
    throw new BillingError('WEBHOOK_SECRET_MISSING', 'sends needs a secret')
  }
  const sender: Sender = {
    fetch: send ?? (async (url, init) => await fetch(url, init)),
    secret: secret ?? (() => []),
  }
  const listeners: Listener<Context>[] = sends.map((event) =>
    on(event, async (ctx: Context, received) => await plan(ctx, event.type, received)),
  )

  return definePlugin(contract, {
    basePath,
    relativePath,
    schema,
    on: [
      ...listeners,
      on(
        DispatchRequested,
        async (ctx: Context, { data }) => await deliver(ctx, sender, data.dispatchId),
      ),
    ],
    requires: usedBy(receives ?? ([] as readonly Webhook[] as Receives)),
    commands: {
      receive: {
        target: ({ callId }) => ({ id: callId, type: 'webhook-call' }),
        handler: async (ctx, { callId }) => await process(ctx, points, callId),
        http: {
          accept: async (ctx: Context, request) => await accept(ctx, points, request),
          addresses: [...points.values()].map(({ description, path, title }) => ({
            ...(description && { description }),
            path,
            title,
          })),
        },
      },
      createDestination: {
        access: MANAGE,
        handler: async (ctx, input) => await destinations.create(ctx, rules, input),
        http: true,
      },
      updateDestination: {
        target: ({ destinationId }) => ({ id: destinationId, type: 'webhook-destination' }),
        access: MANAGE,
        handler: async (ctx, input) => await destinations.update(ctx, rules, input),
        http: true,
      },
      removeDestination: {
        target: ({ destinationId }) => ({ id: destinationId, type: 'webhook-destination' }),
        access: MANAGE,
        handler: async (ctx, { destinationId }) => await destinations.remove(ctx, destinationId),
        http: true,
      },
    },
    queries: {
      listDestinations: {
        access: READ,
        handler: destinations.list,
        http: true,
      },
      listEventTypes: {
        access: READ,
        handler: () =>
          sends.map(({ eventVersion, plugin, title, type }) => ({
            plugin,
            title: title ?? null,
            type,
            version: eventVersion,
          })),
        http: true,
      },
      listAddresses: {
        access: READ,
        handler: ({ mount }, { id }) =>
          [...points.values()]
            .filter((point) => id === undefined || point.id === id)
            .map(({ id: point, path, title }) => ({
              id: point,
              path: `${mount.path}/${path}`,
              title,
              url: mount.url && `${mount.url}/${path}`,
            })),
        http: true,
      },
      listCalls: { access: READ, handler: listCalls, http: true },
      listDispatches: {
        access: READ,
        handler: async (ctx, { destinationId, limit, offset, status }) => {
          const rows = await ctx.db.list(dispatches, {
            limit,
            offset,
            sortBy: { direction: 'desc', field: 'createdAt' },
            where: { ...(destinationId && { destinationId }), ...(status && { status }) },
          })
          return rows.map((row) => ({
            destinationId: row.destinationId,
            eventType: row.eventType,
            id: row.id,
            lastError: row.lastError,
            responseStatus: row.responseStatus,
            status: row.status,
            tries: row.tries,
          }))
        },
        http: true,
      },
    },
    tasks: {
      retry: {
        cron: '* * * * *',
        handler: async (ctx) => {
          await retryCalls(ctx, points)
          await retryDispatches(ctx, sender)
        },
      },
    },
    tables: [calls, destinationsTable, destinationEvents, dispatches],
  })
}
