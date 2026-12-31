import { z } from 'zod'
import { contract, definePlugin, field, on } from '../src/core/index.js'

const nothing = z.object({})

const duesApi = contract('dues', 1)
export const dues = duesApi.table('dues_items', {
  dueOn: field.string(),
  id: field.id(),
  issuedAt: field.string(),
})
export const DueIssued = duesApi.event('DueIssued', {
  data: z.object({ dueOn: z.string() }),
  type: 'dues.item.issued',
  version: 1,
})
export const issue = duesApi.command('issue', { input: z.string(), output: z.string() })
export const isOverdue = duesApi.query('isOverdue', { input: z.string(), output: z.boolean() })

export const duesPlugin = () =>
  definePlugin(duesApi.define([issue, isOverdue, DueIssued]), {
    commands: {
      issue: {
        handler: async (ctx, dueOn) => {
          const row = await ctx.transaction(async (tx) => {
            const created = await tx.create(dues, { dueOn, issuedAt: ctx.now().toISOString() })
            await tx.publish(DueIssued, { dueOn })
            return created
          })
          return row.id
        },
      },
    },
    queries: {
      isOverdue: {
        handler: async (ctx, id) => {
          const row = await ctx.db.find(dues, { id })
          return (
            row !== null && row !== undefined && ctx.now().toISOString().slice(0, 10) > row.dueOn
          )
        },
      },
    },
    tables: [dues],
  })

const remindersApi = contract('reminders', 1)
export const reminders = remindersApi.table('reminders_sent', {
  id: field.id(),
  sentAt: field.string(),
})
export const sentAt = remindersApi.query('sentAt', { input: nothing, output: z.array(z.string()) })

export const remindersPlugin = (isDown: () => boolean = () => false) =>
  definePlugin(remindersApi.define([sentAt]), {
    on: [
      on(DueIssued, async (ctx) => {
        if (isDown()) {
          throw new Error('reminders is down')
        }
        await ctx.transaction((tx) => tx.create(reminders, { sentAt: ctx.now().toISOString() }))
      }),
    ],
    queries: {
      sentAt: {
        handler: async (ctx) =>
          (await ctx.db.list(reminders, { limit: 10 })).map((row) => row.sentAt),
      },
    },
    requires: [DueIssued],
    tables: [reminders],
  })
