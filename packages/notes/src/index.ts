import { definePlugin } from '@2nm-studio/better-billing-core'
import { NoteAdded, noteStyle, notesContract } from './contract/index.js'
import { plain, shout } from './internal/styles.js'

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
