/** Un module témoin : des factures en mémoire, et les rappels que les étapes envoient. */
import { z } from 'zod'
import { contract, definePlugin } from '../src/core/index.js'
import type { StepContext } from '../src/plugins/workflows/index.js'
import { defineWorkflow, when } from '../src/plugins/workflows/index.js'

const api = contract('bills', 1)
const byId = z.object({ billId: z.string() })

export const issueBill = api.command('issue', {
  input: z.object({ billId: z.string(), dueOn: z.string() }),
  output: z.string(),
})
export const payBill = api.command('pay', { input: byId, output: z.string() })
export const readBill = api.query('read', {
  input: byId,
  output: z.object({ dueOn: z.string(), paid: z.boolean() }),
})
export const BillIssued = api.event('BillIssued', {
  data: byId,
  type: 'test.bill.issued',
  version: 1,
})
export const BillPaid = api.event('BillPaid', { data: byId, type: 'test.bill.paid', version: 1 })

const billsContract = api.define([issueBill, payBill, readBill, BillIssued, BillPaid])

export const bills = () => {
  const stored = new Map<string, { dueOn: string; paid: boolean }>()
  return definePlugin(billsContract, {
    commands: {
      issue: {
        handler: async (ctx, { billId, dueOn }) => {
          stored.set(billId, { dueOn, paid: false })
          await ctx.transaction(async (tx) => await tx.publish(BillIssued, { billId }))
          return billId
        },
      },
      pay: {
        handler: async (ctx, { billId }) => {
          const bill = stored.get(billId)
          if (bill) {
            stored.set(billId, { ...bill, paid: true })
          }
          await ctx.transaction(async (tx) => await tx.publish(BillPaid, { billId }))
          return billId
        },
      },
    },
    queries: {
      read: {
        handler: (_ctx, { billId }) => stored.get(billId) ?? { dueOn: '', paid: false },
      },
    },
  })
}

const BillInput = z.object({ billId: z.string() })

/** Les rappels partis, et les pannes à venir. */
export const outbox = () => {
  const sent: string[] = []
  const failing = new Set<string>()

  const remind =
    (step: string) =>
    async (ctx: StepContext, { input }: { input: z.output<typeof BillInput> }) => {
      const bill = await ctx.use(readBill)({ billId: input.billId })
      if (bill.paid) {
        return 'skipped' as const
      }
      if (failing.has(step)) {
        throw new Error('503')
      }
      sent.push(`${input.billId}:${step}`)
    }

  const reminders = defineWorkflow({
    at: { time: '09:00', timeZone: 'Africa/Douala' },
    id: 'bill-reminders',
    input: BillInput,
    start: [
      when(BillIssued, async (ctx, { data }) => {
        const { dueOn } = await ctx.use(readBill)(data)
        return { anchorOn: dueOn, input: data, key: data.billId }
      }),
    ],
    steps: [
      { id: 'before-due', offsetDays: -3, run: remind('before-due'), title: 'Avant échéance' },
      { id: 'overdue', offsetDays: 1, run: remind('overdue') },
      { id: 'last-call', offsetDays: 7, run: remind('last-call') },
    ],
    stop: [when(BillPaid, (_ctx, { data }) => data.billId)],
    uses: [readBill],
    version: 1,
  })

  const nudge = defineWorkflow({
    id: 'bill-nudge',
    input: BillInput,
    steps: [{ id: 'now', offsetDays: 0, run: remind('now') }],
    uses: [readBill],
    version: 1,
  })

  return { failing, nudge, reminders, sent }
}
