/** Un appel entrant : enregistrer, vérifier, lire, traiter, répondre. */
import type { Accepted, Context, RawRequest, Row } from '../../../core/index.js'
import { isUniqueViolation } from '../../../core/index.js'
import type { Incoming, Reply, Webhook } from '../contract/definition.js'
import { calls } from '../repository/tables.js'

/** La taille d'une colonne de texte court. */
const SHORT = 180
/** Après tant d'essais, à la main. */
export const MAX_TRIES = 10

type Call = Row<typeof calls.fields>
type Set = Partial<Pick<Call, 'error' | 'key' | 'processedAt' | 'reply' | 'status' | 'tries'>>

const mark = async (ctx: Context, id: string, set: Set): Promise<void> => {
  await ctx.transaction(async (tx) => {
    await tx.updateMany(calls, { set, where: { id } })
  })
}

const messageOf = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).slice(0, SHORT)

const responseOf = ({ body, contentType, statusCode }: NonNullable<Call['reply']>): Response =>
  new Response(body ?? null, {
    status: statusCode,
    ...(contentType && { headers: { 'content-type': contentType } }),
  })

const replyOf = ({ body, contentType, statusCode = 200 }: Reply): NonNullable<Call['reply']> => ({
  statusCode,
  ...(typeof body === 'string' && { body, ...(contentType && { contentType }) }),
  ...(typeof body === 'object' && {
    body: JSON.stringify(body),
    contentType: contentType ?? 'application/json',
  }),
})

const verified = async (ctx: Context, webhook: Webhook, incoming: Incoming): Promise<boolean> =>
  await Reflect.apply(webhook.verify, undefined, [ctx, incoming])

export const accept = async (
  ctx: Context,
  webhooks: ReadonlyMap<string, Webhook>,
  { body, headers, method, path, url }: RawRequest,
): Promise<Accepted | Response> => {
  const request = { body, headers: { ...headers }, method, url }
  // Enregistré avant tout : rien de ce qui arrive ne se perd.
  const { id } = await ctx.transaction(
    async (tx) =>
      await tx.create(calls, {
        key: crypto.randomUUID(),
        path: path.slice(0, SHORT),
        receivedAt: ctx.now().toISOString(),
        request,
        status: 'received',
        tries: 0,
      }),
  )
  const webhook = webhooks.get(path)
  if (!(webhook && (await verified(ctx, webhook, request)))) {
    await mark(ctx, id, { status: 'rejected' })
    return new Response(null, { status: webhook ? 401 : 404 })
  }
  await mark(ctx, id, { status: 'verified' })
  return { caller: { id: webhook.id, type: 'provider' }, input: { callId: id } }
}

const handled = async (
  ctx: Context,
  webhook: Webhook,
  call: Call,
  event: { readonly id: string; readonly data: unknown },
): Promise<Response> => {
  const tries = call.tries + 1
  try {
    const reply: Reply =
      (await Reflect.apply(webhook.handle, undefined, [ctx, event])) ??
      ({ status: 'processed' } as const)
    const kept = replyOf(reply)
    await mark(ctx, call.id, {
      error: null,
      processedAt: ctx.now().toISOString(),
      reply: kept,
      status: reply.status,
      tries,
    })
    return responseOf(kept)
  } catch (error) {
    await mark(ctx, call.id, { error: messageOf(error), status: 'failed', tries })
    console.error('better-billing: webhook failed', { error, path: call.path })
    // Reçu : la tâche reprend, le service n'a pas à renvoyer.
    return new Response(null, { status: 200 })
  }
}

/** Le même événement, déjà reçu : la même réponse, sans le rejouer s'il a abouti. */
const again = async (
  ctx: Context,
  webhook: Webhook,
  call: Call,
  first: Call,
  event: { readonly id: string; readonly data: unknown },
): Promise<Response> => {
  await mark(ctx, call.id, { status: 'duplicate' })
  if (first.status === 'failed') {
    return await handled(ctx, webhook, first, event)
  }
  // Encore en cours : au service de revenir.
  return first.reply ? responseOf(first.reply) : new Response(null, { status: 409 })
}

export const process = async (
  ctx: Context,
  webhooks: ReadonlyMap<string, Webhook>,
  callId: string,
): Promise<Response> => {
  const call = await ctx.db.find(calls, { id: callId })
  const webhook = call && webhooks.get(call.path)
  if (!(call && webhook && (call.status === 'verified' || call.status === 'failed'))) {
    return new Response(null, { status: 404 })
  }
  let event: { readonly id: string; readonly data: unknown }
  try {
    event = await webhook.parse(call.request)
  } catch (error) {
    await mark(ctx, call.id, { error: messageOf(error), status: 'failed', tries: call.tries + 1 })
    return new Response(null, { status: 200 })
  }
  // Après vérification seulement : un faux appel ne doit pas faire ignorer le vrai.
  const key = `${call.path}:${event.id}`.slice(0, SHORT)
  if (call.key !== key) {
    const first = await ctx.db.find(calls, { key })
    if (first) {
      // Une reprise ne reprend pas la clé d'un autre.
      return await again(ctx, webhook, call, first, event)
    }
    try {
      await mark(ctx, call.id, { key })
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error
      }
      await mark(ctx, call.id, { status: 'duplicate' })
      return new Response(null, { status: 409 })
    }
  }
  return await handled(ctx, webhook, call, event)
}

/** Les appels vérifiés restés sans suite, et ceux en erreur. */
export const retryCalls = async (
  ctx: Context,
  webhooks: ReadonlyMap<string, Webhook>,
): Promise<void> => {
  const before = new Date(ctx.now().getTime() - 60_000).toISOString()
  const waiting = await ctx.db.list(calls, {
    limit: 100,
    where: {
      receivedAt: { lte: before },
      status: { in: ['verified', 'failed'] },
      tries: { lt: MAX_TRIES },
    },
  })
  for (const { id } of waiting) {
    // biome-ignore lint/performance/noAwaitInLoops: un appel après l'autre, chez le même service
    await process(ctx, webhooks, id)
  }
}
