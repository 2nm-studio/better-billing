/** Un module métier minuscule qui envoie par `notifications`, et un moteur qui note tout. */
import { z } from 'zod'
import type { Context } from '../src/core/index.js'
import { contract, definePlugin, on } from '../src/core/index.js'
import type { EngineMessage, SendResult } from '../src/plugins/notifications/contract/index.js'
import {
  defineMessage,
  notificationChannel,
  sendNotification,
} from '../src/plugins/notifications/contract/index.js'

export const billIssued = defineMessage({
  build: ({ number }) => ({
    subject: `Facture ${number}`,
    text: `La facture ${number} est émise.`,
  }),
  channel: 'email',
  id: 'bills.issued',
  input: z.object({ number: z.string().min(1) }),
})

const api = contract('bills', 1)
const issue = api.command('issue', {
  input: z.object({ number: z.string() }),
  output: z.object({ number: z.string() }),
})
const BillIssued = api.event('BillIssued', {
  data: z.object({ number: z.string() }),
  type: 'test.bill.issued',
  version: 1,
})
const billsContract = api.define([issue, BillIssued])

export const bills = ({ required = false } = {}) =>
  definePlugin(billsContract, {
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
        const send = ctx.use(sendNotification)
        await send?.({
          key: event.id,
          to: 'awa@example.com',
          ...billIssued.compose(event.data),
        })
      }),
    ],
    optional: required ? [] : [sendNotification],
    requires: required ? [sendNotification] : [],
  })

/** `next` dit comment le moteur répond à chaque envoi, dans l'ordre ; ensuite il accepte. */
export const engine = (...next: (SendResult | Error | Promise<SendResult>)[]) => {
  const received: EngineMessage[] = []
  const email = notificationChannel.fill('email', {
    send: async (message) => {
      received.push(message)
      const answer = await (next.shift() ?? { outcome: 'sent', providerId: 'p-1' })
      if (answer instanceof Error) {
        throw answer
      }
      return answer
    },
  })
  return { email, received }
}
