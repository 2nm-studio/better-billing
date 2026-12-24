// Ce que l'application de la page compose : un module métier à elle et un moteur d'envoi simulé.
import type { Context } from '@2nm-studio/better-billing'
import { contract, definePlugin, on } from '@2nm-studio/better-billing'
import { notifications } from '@2nm-studio/better-billing/notifications'
import type { EngineMessage } from '@2nm-studio/better-billing/notifications/contract'
import {
  defineMessage,
  notificationChannel,
  sendNotification,
} from '@2nm-studio/better-billing/notifications/contract'
import { z } from 'zod'

export const billIssued = defineMessage({
  build: ({ number }) => ({
    subject: `Facture ${number}`,
    text: `Votre facture ${number} est disponible.`,
  }),
  channel: 'email',
  id: 'bills.issued',
  input: z.object({ number: z.string() }),
})

const RECIPIENT = 'awa@example.com'

/** La messagerie simulée : ce qu'elle répond, et ce qu'elle a reçu. */
export const mailer: {
  mode: 'down' | 'refuses' | 'up'
  readonly received: EngineMessage[]
} = { mode: 'up', received: [] }

/** Ce que chaque clé voulait envoyer : le contenu n'est pas gardé par la bibliothèque. */
export const requests = new Map<string, { readonly number: string }>()

const email = notificationChannel.fill('email', {
  send: (message) => {
    if (mailer.mode === 'down') {
      return Promise.reject(new Error('503 Service Unavailable'))
    }
    if (mailer.mode === 'refuses') {
      return Promise.resolve({ outcome: 'rejected', reason: 'adresse inconnue' })
    }
    mailer.received.push(message)
    return Promise.resolve({ outcome: 'sent' })
  },
})

export const requestFor = (key: string, number: string) => ({
  key,
  to: RECIPIENT,
  ...billIssued.compose({ number }),
})

const api = contract('bills', 1)
const issue = api.command('issue', {
  input: z.object({ number: z.string() }),
  output: z.object({ number: z.string() }),
})
const BillIssued = api.event('BillIssued', {
  data: z.object({ number: z.string() }),
  type: 'playground.bill.issued',
  version: 1,
})

const bills = definePlugin(api.define([issue, BillIssued]), {
  commands: {
    issue: {
      handler: async (ctx, { number }) => {
        await ctx.transaction(async (tx) => await tx.publish(BillIssued, { number }))
        return { number }
      },
    },
  },
  on: [
    on(BillIssued, async (ctx: Context<never, typeof sendNotification>, event) => {
      requests.set(event.id, event.data)
      await ctx.use(sendNotification)?.(requestFor(event.id, event.data.number))
    }),
  ],
  optional: [sendNotification],
})

export const plugins = [
  notifications({ channels: [email], from: 'facturation@clinique.example' }),
  bills,
] as const
