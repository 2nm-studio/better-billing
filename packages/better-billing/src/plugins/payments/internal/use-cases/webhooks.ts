/** Un appel entrant : enregistrer, vérifier, demander l'état, marquer. */
import type { Context, QueryContext, Row, WebhookDelivery } from '../../../../core/index.js'
import type { ListWebhooksInput } from '../../contract/index.js'
import { attempts, webhooks } from '../../repository/tables.js'
import type { Declared } from './collect.js'
import { verifyOne } from './verify.js'

/** Après tant d'essais, à la main. */
const MAX_TRIES = 10
const BATCH = 100
/** La taille d'une colonne de texte court. */
const SHORT = 180

type Received = Row<typeof webhooks.fields>
type Marked = Pick<Received, 'status'> &
  Partial<Pick<Received, 'error' | 'eventId' | 'processedAt' | 'reference' | 'tries'>>

const mark = async (ctx: Context, id: string, set: Marked): Promise<void> => {
  await ctx.transaction(async (tx) => {
    await tx.updateMany(webhooks, { set, where: { id } })
  })
}

const apply = async (ctx: Context, provider: Declared, reference: string): Promise<void> => {
  const attempt = await ctx.db.find(attempts, { provider: provider.id, reference })
  if (!attempt) {
    throw new Error(`no attempt with reference ${reference}`)
  }
  if (attempt.status === 'processing') {
    await verifyOne(ctx, provider, attempt)
  }
}

const handle = async (
  ctx: Context,
  providers: readonly Declared[],
  received: Received,
): Promise<number> => {
  const { id, request, tries } = received
  const provider = providers.find((declared) => declared.id === received.provider)
  const webhook = provider?.details.webhook
  if (!(provider && webhook)) {
    await mark(ctx, id, { status: 'rejected' })
    return 404
  }
  const delivery: WebhookDelivery = { ...request, name: received.provider }
  if (!(await webhook.verify(delivery))) {
    await mark(ctx, id, { status: 'rejected' })
    return 401
  }
  try {
    const events = await webhook.read(delivery)
    const eventId = events
      .map((event) => event.eventId)
      .join(' ')
      .slice(0, SHORT)
    const [first] = events
    const known = { eventId, reference: first?.reference.slice(0, SHORT) ?? null, tries: tries + 1 }
    // Après `verify` seulement : un faux appel ne doit pas faire ignorer le vrai.
    if (await ctx.db.find(webhooks, { eventId, provider: provider.id, status: 'processed' })) {
      await mark(ctx, id, { ...known, status: 'duplicate' })
      return 200
    }
    await mark(ctx, id, { ...known, status: 'received' })
    await Promise.all(events.map(async ({ reference }) => await apply(ctx, provider, reference)))
    await mark(ctx, id, {
      error: null,
      processedAt: ctx.now().toISOString(),
      status: 'processed',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await mark(ctx, id, { error: message.slice(0, SHORT), status: 'failed', tries: tries + 1 })
  }
  return 200
}

export const receive = async (
  ctx: Context,
  providers: readonly Declared[],
  { name, ...request }: WebhookDelivery,
): Promise<Response> => {
  const received = await ctx.transaction(
    async (tx) =>
      await tx.create(webhooks, {
        provider: name.slice(0, SHORT),
        receivedAt: ctx.now().toISOString(),
        request: { ...request, headers: { ...request.headers } },
        status: 'received',
        tries: 0,
      }),
  )
  return new Response(null, { status: await handle(ctx, providers, received) })
}

/** Les appels restés en plan : serveur tombé, prestataire injoignable. */
export const retry = async (ctx: Context, providers: readonly Declared[]): Promise<void> => {
  const pending = await ctx.db.list(webhooks, {
    limit: BATCH,
    where: { status: { in: ['received', 'failed'] }, tries: { lt: MAX_TRIES } },
  })
  await Promise.all(pending.map(async (received) => await handle(ctx, providers, received)))
}

export const list = async (ctx: QueryContext, { limit, offset, status }: ListWebhooksInput) => {
  const rows = await ctx.db.list(webhooks, {
    limit,
    offset,
    sortBy: { direction: 'desc', field: 'receivedAt' },
    where: { ...(status && { status }) },
  })
  return rows.map((row) => ({
    error: row.error,
    id: row.id,
    provider: row.provider,
    receivedAt: row.receivedAt,
    reference: row.reference,
    status: row.status,
    tries: row.tries,
  }))
}
