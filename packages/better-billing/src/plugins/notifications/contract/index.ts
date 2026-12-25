/** Les pièces publiques des notifications : envoyer, relire, et l'emplacement d'un moteur. */
import { z } from 'zod'
import { contract, field } from '../../../core/index.js'

export { defineMessage, type EmailContent } from './message.js'

export const notificationsApi = contract('notifications', 1, {
  title: 'Notifications',
  description: 'Vos messages, envoyés par vos canaux.',
})

const Text = z.string().min(1)

/** 255 : ce qu'une colonne unique accepte sur MySQL. */
const Key = z.string().min(1).max(255)

const content = z.object({ html: Text.optional(), subject: Text, text: Text })
const attachment = z.object({ content: z.base64(), contentType: Text, name: Text })

const envelope = {
  attachments: z.array(attachment).optional(),
  content,
  key: Key,
  message: Key,
  replyTo: Text.optional(),
  to: Text,
}

export const engineMessage = z.object({ ...envelope, from: Text.optional() })
export type EngineMessage = z.output<typeof engineMessage>

export const sendResult = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.literal('sent'), providerId: Text.optional() }),
  z.object({ outcome: z.literal('rejected'), reason: Text }),
])
export type SendResult = z.output<typeof sendResult>

/** Rempli par l'application, sous le nom du canal : `fill('email', { send })`. */
export const notificationChannel = notificationsApi.slot('channel', {
  send: { input: engineMessage, output: sendResult },
})

export const NOTIFICATION_STATUSES = ['pending', 'sent', 'failed', 'rejected'] as const
const status = z.enum(NOTIFICATION_STATUSES)

export const notificationsTable = notificationsApi.table('billing_notifications', {
  attempts: field.integer(),
  channel: field.string(),
  createdAt: field.timestamp(),
  error: field.string().optional(),
  id: field.id(),
  key: field.string({ unique: true }),
  lockedUntil: field.timestamp().optional(),
  message: field.string(),
  providerId: field.string().optional(),
  sentAt: field.timestamp().optional(),
  status: field.enum(NOTIFICATION_STATUSES, { index: true }),
  to: field.string(),
})

const view = z.object({
  attempts: z.number().int(),
  channel: z.string(),
  createdAt: z.string(),
  error: z.string().nullable(),
  id: z.string(),
  key: z.string(),
  message: z.string(),
  providerId: z.string().nullable(),
  sentAt: z.string().nullable(),
  status,
  to: z.string(),
})

export const sendNotification = notificationsApi.command('send', {
  title: 'Envoyer un message',
  input: z.object({
    ...envelope,
    channel: Text,
    from: Text.optional(),
    /** Une adresse, ou une référence que l'annuaire connaît. */
    to: z.union([Text, z.object({ id: Text, type: Text })]),
  }),
  output: z.object({ id: z.string(), status: z.enum(['sent', 'rejected']) }),
})

export const getNotification = notificationsApi.query('get', {
  title: 'Lire un message',
  input: z.object({ key: Key }),
  output: view.nullable(),
})

export const listNotifications = notificationsApi.query('list', {
  title: 'Lister les messages',
  input: z.object({
    limit: z.number().int().min(1).max(100).default(50),
    offset: z.number().int().min(0).default(0),
    status: status.optional(),
  }),
  output: z.array(view),
})

/** Un message qui ne partira jamais. L'adresse n'y est pas : c'est une donnée personnelle. */
export const NotificationRejected = notificationsApi.event('NotificationRejected', {
  title: 'Message refusé',
  data: z.object({
    channel: z.string(),
    key: z.string(),
    message: z.string(),
    notificationId: z.string(),
    reason: z.string(),
  }),
  type: 'billing.notification.rejected',
  version: 1,
})
