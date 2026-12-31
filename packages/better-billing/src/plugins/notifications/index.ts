/** `notifications` : envoyer une fois ce qu'un autre module a écrit. */
import type { Context, Filler, MountOptions, SchemaOptions } from '../../core/index.js'
import { BillingError, definePlugin } from '../../core/index.js'
import { dialable, getProfile } from '../directory/contract/index.js'
import {
  getNotification,
  listNotifications,
  NotificationRejected,
  notificationChannel,
  notificationsApi,
  notificationsTable,
  sendNotification,
} from './contract/index.js'
import { send } from './internal/send.js'

const contract = notificationsApi.define([
  sendNotification,
  getNotification,
  listNotifications,
  notificationChannel,
  NotificationRejected,
])

const BY_PHONE = new Set(['sms', 'whatsapp'])

/** Le premier téléphone ou le premier e-mail de la fiche, selon le canal. */
const addressOf = async (
  ctx: Context<never, typeof getProfile>,
  ref: { readonly id: string; readonly type: string },
  channel: string,
): Promise<string> => {
  const profile = await ctx.use(getProfile)?.(ref)
  const phone = profile?.phones[0]
  const found = BY_PHONE.has(channel) ? phone && dialable(phone) : profile?.emails[0]?.address
  if (!found) {
    throw new BillingError('NOTIFICATION_NO_ADDRESS', `${ref.type}/${ref.id} on ${channel}`)
  }
  return found
}

export interface NotificationsOptions<Channels> extends MountOptions {
  /** Les moteurs d'envoi, un par canal. */
  readonly channels: Channels
  /** L'expéditeur quand l'appelant n'en donne pas. */
  readonly from?: string | undefined
}

export const notifications = <
  const Channels extends readonly Filler<'notifications', 'channel'>[],
  const Schema extends SchemaOptions = Record<never, never>,
>({
  schema,
  basePath,
  relativePath,
  channels,
  from,
}: NotificationsOptions<Channels> & {
  readonly schema?: Schema | undefined
}) =>
  definePlugin(contract, {
    basePath,
    relativePath,
    schema,
    commands: {
      send: {
        target: ({ key }) => ({ id: key, type: 'notification' }),
        handler: async (ctx: Context<never, typeof getProfile>, { to, ...input }) => {
          const known = typeof to === 'string'
          const address = known ? to : await addressOf(ctx, to, input.channel)
          const request = { from, ...input, to: address }
          return await send(ctx, ctx.slot(notificationChannel), request, !known)
        },
      },
    },
    optional: [getProfile],
    queries: {
      get: {
        handler: async (ctx, { key }) => await ctx.db.find(notificationsTable, { key }),
      },
      list: {
        handler: async (ctx, { limit, offset, status }) => {
          const rows = await ctx.db.list(notificationsTable, {
            limit,
            offset,
            sortBy: { direction: 'asc', field: 'createdAt' },
            ...(status && { where: { status } }),
          })
          return [...rows]
        },
      },
    },
    slots: { channel: channels },
    tables: [notificationsTable],
  })
