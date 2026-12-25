/** `notifications` : envoyer une fois ce qu'un autre module a écrit. */
import type { Context, Filler, MountOptions } from '../../core/index.js'
import { definePlugin } from '../../core/index.js'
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

export interface NotificationsOptions<Channels> extends MountOptions {
  /** Les moteurs d'envoi, un par canal. */
  readonly channels: Channels
  /** L'expéditeur quand l'appelant n'en donne pas. */
  readonly from?: string | undefined
}

export const notifications = <
  const Channels extends readonly Filler<'notifications', 'channel'>[],
>({
  basePath,
  channels,
  from,
}: NotificationsOptions<Channels>) =>
  definePlugin(contract, {
    basePath,
    commands: {
      send: {
        target: ({ key }) => ({ id: key, type: 'notification' }),
        handler: async (ctx: Context, input) =>
          await send(ctx, ctx.slot(notificationChannel), { from, ...input }),
      },
    },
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
