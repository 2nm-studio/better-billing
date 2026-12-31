/** Un événement choisi part vers chaque destination, signé, avec ses reprises. */
import type { CloudEvent, Context, Row } from '../../../core/index.js'
import { DispatchRequested } from '../contract/index.js'
import { destinationEvents, destinations, dispatches } from '../repository/tables.js'

export interface Sender {
  readonly fetch: (url: string, init: RequestInit) => Promise<Response>
  /** Donné par l'application à chaque envoi ; deux pendant un changement. */
  readonly secret: (destination: {
    readonly id: string
    readonly url: string
  }) => string | readonly string[] | Promise<string | readonly string[]>
}

/** En minutes, après chaque échec ; au-delà du dixième essai, `failed`. */
const DELAYS = [1, 5, 30, 120, 360, 720, 720, 720, 720] as const
const TIMEOUT = 10_000
const BATCH = 100
const SHORT = 180

type Dispatch = Row<typeof dispatches.fields>
type Destination = Row<typeof destinations.fields>

const later = (ctx: Context, minutes: number): string =>
  new Date(ctx.now().getTime() + minutes * 60_000).toISOString()

const sign = async (secret: string, text: string): Promise<string> => {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { hash: 'SHA-256', name: 'HMAC' },
    false,
    ['sign'],
  )
  const signed = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(text)))
  return Array.from(signed, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

const post = async (
  ctx: Context,
  sender: Sender,
  { id, payload }: Dispatch,
  destination: Destination,
): Promise<number> => {
  const secrets = [await sender.secret({ id: destination.id, url: destination.url })].flat()
  const body = JSON.stringify(payload)
  const at = Math.floor(ctx.now().getTime() / 1000)
  const signatures = await Promise.all(
    secrets.map(async (secret) => `v1=${await sign(secret, `${at}.${body}`)}`),
  )
  const response = await sender.fetch(destination.url, {
    body,
    headers: {
      'content-type': 'application/cloudevents+json',
      'x-billing-delivery': id,
      'x-billing-signature': [`t=${at}`, ...signatures].join(','),
    },
    method: 'POST',
    // Une redirection mènerait ailleurs que l'adresse acceptée.
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT),
  })
  return response.status
}

const attempt = async (
  ctx: Context,
  sender: Sender,
  dispatch: Dispatch,
  destination: Destination,
): Promise<void> => {
  const tries = dispatch.tries + 1
  let responseStatus: number | null = null
  let lastError: string | null = null
  try {
    responseStatus = await post(ctx, sender, dispatch, destination)
    if (responseStatus < 200 || responseStatus >= 300) {
      lastError = `answered ${responseStatus}`
    }
  } catch (error) {
    lastError = (error instanceof Error ? error.message : String(error)).slice(0, SHORT)
  }
  const delay = DELAYS[tries - 1]
  const failed = delay === undefined ? 'failed' : 'pending'
  await ctx.transaction(async (tx) => {
    await tx.updateMany(dispatches, {
      set: {
        lastError,
        nextTryAt: later(ctx, delay ?? 0),
        responseStatus,
        sentAt: lastError ? null : ctx.now().toISOString(),
        status: lastError ? failed : 'sent',
        tries,
      },
      where: { id: dispatch.id },
    })
  })
}

/**
 * Un envoi par destination concernée. L'écouteur n'a qu'une transaction : il
 * note les envois et demande leur départ, chacun pour soi.
 */
export const plan = async (
  ctx: Context,
  /** Le type déclaré : celui que les destinations choisissent, sans version. */
  type: string,
  event: CloudEvent,
): Promise<void> => {
  const chosen = await ctx.db.list(destinationEvents, { limit: BATCH, where: { eventType: type } })
  const active = await ctx.db.list(destinations, {
    limit: BATCH,
    where: { active: true, id: { in: chosen.map(({ destinationId }) => destinationId) } },
  })
  if (active.length === 0) {
    return
  }
  await ctx.transaction(async (tx) => {
    const made = await tx.createMany(
      dispatches,
      active.map(({ id }) => ({
        createdAt: ctx.now().toISOString(),
        destinationId: id,
        eventId: event.id,
        eventType: type,
        nextTryAt: later(ctx, DELAYS[0]),
        payload: { ...event },
        status: 'pending' as const,
        tries: 0,
      })),
    )
    for (const { id } of made) {
      // biome-ignore lint/performance/noAwaitInLoops: les événements d'une transaction, un à un
      await tx.publish(DispatchRequested, { dispatchId: id })
    }
  })
}

const send = async (ctx: Context, sender: Sender, dispatch: Dispatch): Promise<void> => {
  const destination = await ctx.db.find(destinations, {
    active: true,
    id: dispatch.destinationId,
  })
  if (destination) {
    await attempt(ctx, sender, dispatch, destination)
  }
}

export const deliver = async (ctx: Context, sender: Sender, dispatchId: string): Promise<void> => {
  const dispatch = await ctx.db.find(dispatches, { id: dispatchId })
  if (dispatch?.status === 'pending' && dispatch.tries === 0) {
    await send(ctx, sender, dispatch)
  }
}

export const retryDispatches = async (ctx: Context, sender: Sender): Promise<void> => {
  const waiting = await ctx.db.list(dispatches, {
    limit: BATCH,
    where: { nextTryAt: { lte: ctx.now().toISOString() }, status: 'pending' },
  })
  await Promise.all(waiting.map(async (one) => await send(ctx, sender, one)))
}
