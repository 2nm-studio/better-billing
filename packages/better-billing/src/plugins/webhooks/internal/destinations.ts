/** Les destinations, et ce que chacune a choisi. */
import type { Context, QueryContext, Row } from '../../../core/index.js'
import { BillingError } from '../../../core/index.js'
import { destinationEvents, destinations, dispatches } from '../repository/tables.js'

export interface Rules {
  /** Ouvre `http` et les adresses locales, pour le développement. */
  readonly allowInsecureUrls: boolean
  /** Les types d'événements que l'application laisse sortir. */
  readonly sendable: ReadonlySet<string>
}

const PRIVATE_V4 = /^(?:0|10|127)\.|^169\.254\.|^192\.168\.|^172\.(?:1[6-9]|2\d|3[01])\./u
const PRIVATE_V6 = /^\[(?:::|f[cd]|fe80)/u
const CHOICES = 1000

const checkUrl = (url: string, { allowInsecureUrls }: Rules): void => {
  const { hostname, protocol } = new URL(url)
  const local =
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    PRIVATE_V4.test(hostname) ||
    PRIVATE_V6.test(hostname)
  if (!allowInsecureUrls && (protocol !== 'https:' || local)) {
    throw new BillingError('WEBHOOK_URL_REFUSED', `${url} is not a public https address`)
  }
}

const checkEvents = (events: readonly string[], { sendable }: Rules): readonly string[] => {
  const unknown = events.filter((type) => !sendable.has(type))
  if (unknown.length > 0) {
    throw new BillingError('WEBHOOK_EVENT_UNKNOWN', `not sendable: ${unknown.join(', ')}`)
  }
  return [...new Set(events)].sort((a, b) => a.localeCompare(b))
}

const shown = async (ctx: QueryContext, { active, id, url }: Row<typeof destinations.fields>) => {
  const chosen = await ctx.db.list(destinationEvents, {
    limit: CHOICES,
    sortBy: { direction: 'asc', field: 'eventType' },
    where: { destinationId: id },
  })
  return { active, events: chosen.map(({ eventType }) => eventType), id, url }
}

const found = async (ctx: QueryContext, id: string) => {
  const destination = await ctx.db.find(destinations, { id })
  if (!destination) {
    throw new BillingError('WEBHOOK_DESTINATION_UNKNOWN', `no destination ${id}`)
  }
  return destination
}

export const create = async (
  ctx: Context,
  rules: Rules,
  { events, url }: { events: readonly string[]; url: string },
) => {
  checkUrl(url, rules)
  const chosen = checkEvents(events, rules)
  const id = await ctx.transaction(async (tx) => {
    const made = await tx.create(destinations, {
      active: true,
      createdAt: ctx.now().toISOString(),
      url,
    })
    await tx.createMany(
      destinationEvents,
      chosen.map((eventType) => ({ destinationId: made.id, eventType })),
    )
    return made.id
  })
  return await shown(ctx, await found(ctx, id))
}

export const update = async (
  ctx: Context,
  rules: Rules,
  {
    active,
    destinationId,
    events,
    url,
  }: {
    active?: boolean | undefined
    destinationId: string
    events?: readonly string[] | undefined
    url?: string | undefined
  },
) => {
  if (url !== undefined) {
    checkUrl(url, rules)
  }
  const chosen = events && checkEvents(events, rules)
  await found(ctx, destinationId)
  await ctx.transaction(async (tx) => {
    const set = { ...(active !== undefined && { active }), ...(url !== undefined && { url }) }
    if (Object.keys(set).length > 0) {
      await tx.updateMany(destinations, { set, where: { id: destinationId } })
    }
    if (chosen) {
      await tx.deleteMany(destinationEvents, { destinationId })
      await tx.createMany(
        destinationEvents,
        chosen.map((eventType) => ({ destinationId, eventType })),
      )
    }
  })
  return await shown(ctx, await found(ctx, destinationId))
}

export const remove = async (ctx: Context, destinationId: string) => {
  await found(ctx, destinationId)
  await ctx.transaction(async (tx) => {
    await tx.deleteMany(dispatches, { destinationId })
    await tx.deleteMany(destinationEvents, { destinationId })
    await tx.deleteMany(destinations, { id: destinationId })
  })
  return { removed: true }
}

export const list = async (
  ctx: QueryContext,
  { limit, offset }: { limit: number; offset: number },
) => {
  const rows = await ctx.db.list(destinations, {
    limit,
    offset,
    sortBy: { direction: 'asc', field: 'createdAt' },
  })
  return await Promise.all(rows.map(async (row) => await shown(ctx, row)))
}
