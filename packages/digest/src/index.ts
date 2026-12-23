import type { RepositorySettings } from '@2nm-studio/better-billing-core'
import { definePlugin, on } from '@2nm-studio/better-billing-core'
import { listNotes, NoteAdded } from '@2nm-studio/better-billing-notes/contract'
import type { digestRepository } from './contract/index.js'
import { digestContract, entries } from './contract/index.js'

export interface DigestOptions {
  /** Pour montrer la reprise : l'écouteur échoue tant qu'elle répond vrai. */
  readonly isDown?: () => boolean
  readonly repository: RepositorySettings<typeof digestRepository>
}

export const digest = ({ isDown, repository }: DigestOptions) =>
  definePlugin(digestContract, {
    on: [
      on(NoteAdded, async (ctx, event) => {
        if (isDown?.()) {
          throw new Error('digest est en panne')
        }
        await ctx.transaction(async (tx) => {
          await tx.create(entries, { note: event.data.text })
        })
      }),
    ],
    queries: {
      mostNoted: { handler: async (ctx) => await ctx.repository.mostNoted({}) },
      summary: {
        handler: async (ctx) => {
          const all = await ctx.use(listNotes)({})
          const label = all.length > 1 ? 'notes' : 'note'
          return all.length === 0 ? 'Aucune note' : `${all.length} ${label} : ${all.join(' · ')}`
        },
      },
    },
    repository,
    requires: [listNotes],
    tables: [entries],
  })
