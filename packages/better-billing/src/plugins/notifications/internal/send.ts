/**
 * Envoyer une fois : réserver la clé, appeler le moteur hors transaction, noter le résultat.
 */
import type { Context, Row, TransactionWriter } from '../../../core/index.js'
import { BillingError } from '../../../core/index.js'
import type { EngineMessage, SendResult } from '../contract/index.js'
import { NotificationRejected, notificationsTable } from '../contract/index.js'

/** Au-delà, l'envoi est tenu pour abandonné : un serveur est tombé pendant qu'il envoyait. */
const LEASE_MS = 60_000
const MAX_ERROR = 500

export type SendRequest = EngineMessage & { readonly channel: string }

type Engines = ReadonlyMap<
  string,
  { readonly send: (message: EngineMessage) => Promise<SendResult> }
>

type Notification = Row<(typeof notificationsTable)['fields']>

const settled = ({ id, status }: Pick<Notification, 'id' | 'status'>) =>
  status === 'sent' || status === 'rejected' ? { id, status } : undefined

/** La ligne réservée pour cet essai, ou le résultat déjà connu. */
const claim = async (tx: TransactionWriter, request: SendRequest, now: Date, looked: boolean) => {
  const { channel, key, message, to } = request
  const lockedUntil = new Date(now.getTime() + LEASE_MS).toISOString()
  const found = await tx.find(notificationsTable, { key })
  if (!found) {
    const created = await tx.create(notificationsTable, {
      attempts: 1,
      channel,
      createdAt: now.toISOString(),
      key,
      lockedUntil,
      message,
      status: 'pending',
      to,
    })
    return { attempts: 1, id: created.id }
  }
  if (found.channel !== channel || found.message !== message || (!looked && found.to !== to)) {
    throw new BillingError('NOTIFICATION_KEY_REUSED', `${key} was used for another send`)
  }
  const done = settled(found)
  if (done) {
    return { done }
  }
  if (found.status === 'pending' && found.lockedUntil && Date.parse(found.lockedUntil) > +now) {
    throw new BillingError('NOTIFICATION_IN_PROGRESS', `${key} is being sent`)
  }
  const attempts = found.attempts + 1
  await tx.updateMany(notificationsTable, {
    set: { attempts, lockedUntil, status: 'pending' },
    where: { id: found.id },
  })
  return { attempts, id: found.id }
}

export const send = async (
  ctx: Context,
  engines: Engines,
  request: SendRequest,
  /** L'adresse vient de l'annuaire. */
  looked = false,
) => {
  const { channel, key, message } = request
  const engine = engines.get(channel)
  if (!engine) {
    throw new BillingError('CHANNEL_MISSING', `no engine fills the channel ${channel}`)
  }
  const claimed = await ctx.transaction(async (tx) => await claim(tx, request, ctx.now(), looked))
  if (claimed.done) {
    return claimed.done
  }
  const { attempts, id } = claimed
  // Un essai repris par un autre ne note plus rien.
  const mine = { attempts, id }

  let result: SendResult
  try {
    result = await engine.send(request)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    await ctx.transaction(async (tx) => {
      await tx.updateMany(notificationsTable, {
        set: { error: reason.slice(0, MAX_ERROR), lockedUntil: null, status: 'failed' },
        where: mine,
      })
    })
    throw error
  }

  await ctx.transaction(async (tx) => {
    if (result.outcome === 'sent') {
      await tx.updateMany(notificationsTable, {
        set: {
          error: null,
          lockedUntil: null,
          providerId: result.providerId ?? null,
          sentAt: ctx.now().toISOString(),
          status: 'sent',
        },
        where: mine,
      })
      return
    }
    const noted = await tx.updateMany(notificationsTable, {
      set: { error: result.reason.slice(0, MAX_ERROR), lockedUntil: null, status: 'rejected' },
      where: mine,
    })
    if (noted > 0) {
      await tx.publish(NotificationRejected, {
        channel,
        key,
        message,
        notificationId: id,
        reason: result.reason,
      })
    }
  })
  return { id, status: result.outcome }
}
