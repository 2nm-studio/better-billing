// Des plugins témoins, sans métier : `digest` dépend de `notes`, `bills` montre l'autorisation.
import type { QueryContext } from '@2nm-studio/better-billing'
import { contract, definePlugin, field, on } from '@2nm-studio/better-billing'
import { z } from 'zod'

const notesApi = contract('notes', 1)

export const addNote = notesApi.command('add', {
  input: z.object({ style: z.enum(['plain', 'shout']), text: z.string().trim().min(1).max(60) }),
  output: z.string(),
})
export const listNotes = notesApi.query('list', {
  input: z.object({}),
  output: z.array(z.string()),
})
export const NoteAddedData = z.object({ text: z.string() })
export const NoteAdded = notesApi.event('NoteAdded', {
  data: NoteAddedData,
  type: 'playground.note.added',
  version: 1,
})
export const noteStyle = notesApi.slot('style', {
  apply: { input: z.string(), output: z.string() },
})

const notesContract = notesApi.define([addNote, listNotes, NoteAdded, noteStyle])

const plain = noteStyle.fill('plain', { apply: (text) => text })
const shout = noteStyle.fill('shout', { apply: (text) => text.toLocaleUpperCase('fr') })

export const notes = () => {
  const saved: string[] = []

  return definePlugin(notesContract, {
    commands: {
      add: {
        handler: async (ctx, { style, text }) => {
          const chosen = ctx.slot(noteStyle).get(style)
          const note = chosen ? await chosen.apply(text) : text
          saved.push(note)
          // Le fait est enregistré dans la base de l'application.
          await ctx.transaction(async (tx) => {
            await tx.publish(NoteAdded, { text: note })
          })
          return note
        },
      },
    },
    queries: { list: { handler: () => [...saved] } },
    slots: { style: [plain, shout] },
  })
}

const digestApi = contract('digest', 1)
const summary = digestApi.query('summary', { input: z.object({}), output: z.string() })

const entries = digestApi.table('digest_entries', { id: field.id(), note: field.string() })

/** Pour le parcours : la page fait tomber l'écouteur en panne. */
export const outages = new Set<string>()

export const digest = () =>
  definePlugin(digestApi.define([summary]), {
    on: [
      on(NoteAdded, async (ctx, event) => {
        if (outages.has('digest')) {
          throw new Error('digest est en panne')
        }
        await ctx.transaction(async (tx) => {
          await tx.create(entries, { note: event.data.text })
        })
      }),
    ],
    tables: [entries],
    queries: {
      summary: {
        handler: async (ctx) => {
          const all = await ctx.use(listNotes)({})
          const label = all.length > 1 ? 'notes' : 'note'
          return all.length === 0 ? 'Aucune note' : `${all.length} ${label} : ${all.join(' · ')}`
        },
      },
    },
    requires: [listNotes],
  })

const billsApi = contract('bills', 1)
const nothing = z.object({})
const oneBill = z.object({ billId: z.string() })

const issueBill = billsApi.command('issue', { input: nothing, output: z.string() })
const getBill = billsApi.query('get', { input: oneBill, output: z.string() })
const voidBill = billsApi.command('void', { input: oneBill, output: z.string() })
const BillVoided = billsApi.event('BillVoided', {
  data: oneBill,
  type: 'playground.bill.voided',
  version: 1,
})

const demoBills = billsApi.table('demo_bills', {
  id: field.id(),
  recipientId: field.string(),
  status: field.enum(['open', 'voided']),
})

/** À qui est la facture ; `null` si elle n'existe pas. */
const recipientOf = async (ctx: QueryContext, billId: string) => {
  const bill = await ctx.db.find(demoBills, { id: billId })
  return bill && [{ as: 'recipient', ref: { id: bill.recipientId, type: 'user' } }]
}

export const bills = () =>
  definePlugin(billsApi.define([issueBill, getBill, voidBill, BillVoided]), {
    commands: {
      // Sans règle d'accès : seule l'application peut émettre.
      issue: {
        handler: async (ctx) => {
          const bill = await ctx.transaction(
            async (tx) =>
              (await tx.find(demoBills, { recipientId: 'awa' })) ??
              (await tx.create(demoBills, { recipientId: 'awa', status: 'open' })),
          )
          return bill.id
        },
      },
      void: {
        http: { method: 'DELETE', path: ':billId' },
        access: {
          action: 'bills.void',
          concerns: async (ctx, { billId }) => await recipientOf(ctx, billId),
        },
        handler: async (ctx, { billId }) =>
          await ctx.transaction(async (tx) => {
            const changed = await tx.updateMany(demoBills, {
              set: { status: 'voided' },
              where: { id: billId, status: 'open' },
            })
            if (changed === 0) {
              return 'déjà annulée'
            }
            await tx.publish(BillVoided, { billId }, { subject: `bill/${billId}` })
            return 'annulée'
          }),
      },
    },
    queries: {
      get: {
        http: { path: ':billId' },
        access: {
          action: 'bills.read',
          concerns: async (ctx, { billId }) => await recipientOf(ctx, billId),
        },
        handler: async (ctx, { billId }) => {
          const bill = await ctx.db.find(demoBills, { id: billId })
          return bill?.status === 'voided' ? 'annulée' : 'ouverte'
        },
      },
    },
    tables: [demoBills],
  })
