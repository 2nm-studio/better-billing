// Deux plugins témoins, sans métier : `digest` dépend de `notes`.
import { contract, definePlugin, on } from '@2nm-studio/better-billing'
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
export const NoteAddedData = z.string()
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

export const digest = () =>
  definePlugin(digestApi.define([summary]), {
    on: [
      on(NoteAdded, () => {
        // Enregistré dans le registre ; la livraison des événements viendra plus tard.
      }),
    ],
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
