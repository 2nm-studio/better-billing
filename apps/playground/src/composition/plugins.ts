// Deux plugins témoins, sans métier : `digest` dépend de `notes`.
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
