import { describe, expect, it } from 'vitest'
import type { CloudEvent, Context } from '../src/core/index.js'
import { contract, createBilling, definePlugin, on } from '../src/core/index.js'
import { amount, noDatabase, text } from './fixtures.js'

const paymentsApi = contract('payments', 1)
const createPayment = paymentsApi.command('create', { input: amount, output: text })
const PaymentConfirmed = paymentsApi.event('PaymentConfirmed', {
  type: 'billing.payment.confirmed',
  version: 1,
  data: text,
})
type PaymentConfirmed = CloudEvent<string>

const payments = () =>
  definePlugin(paymentsApi.define([createPayment, PaymentConfirmed]), {
    commands: { create: { handler: (_ctx, value) => `paid ${value}` } },
  })

const invoicingApi = contract('invoicing', 1)
const invoicingContract = invoicingApi.define([])

const received: PaymentConfirmed = {
  data: 'pay-1',
  datacontenttype: 'application/json',
  id: 'evt-1',
  source: '/better-billing/payments',
  specversion: '1.0',
  time: '2026-12-23T10:00:00Z',
  type: 'billing.payment.confirmed.v1',
}

describe('listeners', () => {
  it('receive the context of their plugin, then the whole event', async () => {
    const seen: string[] = []
    const allocatePayment = async (ctx: Context<typeof createPayment>, event: PaymentConfirmed) => {
      seen.push(event.id, event.data, await ctx.use(createPayment)(2))
    }
    const invoicing = definePlugin(invoicingContract, {
      on: [on(PaymentConfirmed, allocatePayment)],
      requires: [createPayment],
    })

    const billing = createBilling({ database: noDatabase, plugins: [invoicing, payments()] })
    const [listener] = billing.$registry.listeners
    await listener?.handler(received)

    expect(seen).toEqual(['evt-1', 'pay-1', 'paid 2'])
  })

  it('know the type of the data without annotating it', () => {
    const invoicing = definePlugin(invoicingContract, {
      on: [
        on(PaymentConfirmed, (_ctx, event) => {
          event.data.toUpperCase()
          // @ts-expect-error data is a text
          String(event.data.missing)
        }),
      ],
    })
    expect(invoicing.on).toHaveLength(1)
  })
})

describe('declared dependencies', () => {
  const greedy = (ctx: Context<typeof createPayment>) => {
    ctx.use(createPayment)
  }

  it('refuses at compile time a listener asking for more than declared', () => {
    const invoicing = definePlugin(invoicingContract, {
      // @ts-expect-error createPayment is not declared
      on: [on(PaymentConfirmed, greedy)],
    })
    expect(invoicing.on).toHaveLength(1)
  })

  it('refuses at compile time a command asking for more than declared', () => {
    const api = contract('curious', 1)
    const look = api.command('look', { input: text, output: text })
    const handler = (ctx: Context<typeof createPayment>, value: string) => {
      greedy(ctx)
      return value
    }
    const curious = definePlugin(api.define([look]), {
      // @ts-expect-error createPayment is not declared
      commands: { look: { handler } },
    })
    expect(curious.requires).toEqual([])
  })
})

describe('event names', () => {
  it('start with a capital', () => {
    // @ts-expect-error an event name starts with a capital
    const event = paymentsApi.event('paymentFailed', { type: 'x', version: 1, data: text })
    expect(event.name).toBe('paymentFailed')
  })
})
