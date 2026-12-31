/** `directory` : vos fonctions, qui disent qui se cache derrière une référence. */
import type { MountOptions } from '../../core/index.js'
import { BillingError, definePlugin } from '../../core/index.js'
import type { Kind } from './contract/index.js'
import {
  directoryApi,
  getProfile,
  getProfiles,
  KINDS,
  listTypes,
  normalized,
  Profile,
  ProfileInput,
  searchProfiles,
} from './contract/index.js'
import type { DirectoryRow } from './row.js'
import { emptied } from './row.js'

export type { Address, Profile } from './contract/index.js'

export type { DirectoryRow } from './row.js'

type Identified = DirectoryRow & { readonly id: string }

export interface SearchRequest {
  readonly cursor?: string | undefined
  readonly limit: number
  readonly query?: string | undefined
}

export interface DirectorySource {
  readonly get: (id: string) => Promise<DirectoryRow | null | undefined>
  /** Sans elle, `get` est appelé un par un. */
  readonly getMany?: ((ids: readonly string[]) => Promise<readonly Identified[]>) | undefined
  /** `user` et `organization` n'en ont pas besoin. */
  readonly kind?: Kind | undefined
  /** Le nom affiché du type, par langue. */
  readonly label?: Readonly<Record<string, string>> | undefined
  /** Pour choisir une référence à l'écran. */
  readonly search?:
    | ((
        request: SearchRequest,
      ) => Promise<{ readonly items: readonly Identified[]; readonly nextCursor?: string }>)
    | undefined
}

const read = { access: { action: 'directory.read' }, http: true } as const

export const directory = (
  sources: Readonly<Record<string, DirectorySource>>,
  options: MountOptions = {},
) => {
  const types = Object.entries(sources).map(([type, { kind, label }]) => {
    const shape = kind ?? KINDS.find((known) => known === type)
    if (!shape) {
      throw new BillingError('DIRECTORY_INVALID', `${type}: say its kind, user or organization`)
    }
    return { kind: shape, label: label ?? null, type }
  })
  const kinds = new Map(types.map(({ kind, type }) => [type, kind]))
  const entryOf = (type: string, id: string, row: DirectoryRow) => {
    // Seuls les champs d'une fiche sortent de votre ligne.
    const given = ProfileInput.parse(emptied(row))
    const profile = Profile.parse(normalized(kinds.get(type) ?? 'user', given))
    return { ...profile, id, type }
  }
  const sourceOf = (type: string) => (Object.hasOwn(sources, type) ? sources[type] : undefined)
  const one = async (type: string, id: string) => {
    const row = await sourceOf(type)?.get(id)
    return row ? entryOf(type, id, row) : null
  }

  return definePlugin(directoryApi.define([getProfile, getProfiles, searchProfiles, listTypes]), {
    basePath: options.basePath,
    relativePath: options.relativePath,
    queries: {
      get: { ...read, handler: async (_ctx, { id, type }) => await one(type, id) },
      getMany: {
        ...read,
        handler: async (_ctx, { ids, type }) => {
          const many = sourceOf(type)?.getMany
          if (many) {
            const rows = await many(ids)
            return rows.map((row) => entryOf(type, row.id, row))
          }
          const found = await Promise.all(ids.map(async (id) => await one(type, id)))
          return found.filter((entry) => entry !== null)
        },
      },
      search: {
        access: { action: 'directory.search' },
        handler: async (_ctx, { type, ...request }) => {
          const page = await sourceOf(type)?.search?.(request)
          return {
            items: (page?.items ?? []).map((row) => entryOf(type, row.id, row)),
            nextCursor: page?.nextCursor ?? null,
          }
        },
        http: true,
      },
      types: { ...read, handler: () => types },
    },
  })
}
