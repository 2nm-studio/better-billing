/** Les pièces publiques de l'annuaire. Aucune table : vos données restent chez vous. */
import { z } from 'zod'
import { contract } from '../../../core/index.js'
import { KINDS, Profile } from './profile.js'

export const directoryApi = contract('directory', 1, {
  title: 'Annuaire',
  description: 'Le nom et les coordonnées derrière une référence.',
})

export * from './profile.js'

const Text = z.string().min(1)

export const Entry = Profile.extend({ id: Text, type: Text })

export const getProfile = directoryApi.query('get', {
  title: 'Lire une fiche',
  input: z.object({ id: Text, type: Text }),
  output: Entry.nullable(),
})

export const getProfiles = directoryApi.query('getMany', {
  title: 'Lire plusieurs fiches',
  input: z.object({ ids: z.array(Text).max(100), type: Text }),
  output: z.array(Entry),
})

export const searchProfiles = directoryApi.query('search', {
  title: 'Chercher une fiche',
  input: z.object({
    cursor: Text.optional(),
    limit: z.number().int().min(1).max(100).default(20),
    query: z.string().optional(),
    type: Text,
  }),
  output: z.object({ items: z.array(Entry), nextCursor: z.string().nullable() }),
})

export const listTypes = directoryApi.query('types', {
  title: 'Lister les types de références',
  input: z.object({}),
  output: z.array(
    z.object({
      kind: z.enum(KINDS),
      label: z.record(z.string(), z.string()).nullable(),
      type: Text,
    }),
  ),
})
