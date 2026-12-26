/** Où vit chaque plugin : ses fonctions, et la commande qui reconnaît son appelant. */
import type { Ref } from './access.js'
import { CompositionError } from './errors.js'
import type { Metadata } from './hooks.js'
import type { Accept, Accepting, PublicAddress, RawRequest } from './http/accept.js'
import type { HttpOptions } from './http/handler.js'
import { basePathOf } from './http/handler.js'
import { prefixOf } from './http/routes.js'
import type { Plugin } from './plugin.js'

export interface PublishedAddress extends PublicAddress {
  readonly plugin: string
}

export interface Mount {
  readonly path: string
  /** Celui de `createBilling`, sans barre finale. */
  readonly publicUrl: string | null
  readonly url: string | null
}

export interface Receiver {
  readonly accept: Accept
  readonly addresses: readonly PublicAddress[]
  readonly call: (
    input: unknown,
    entry: { author: Ref; metadata?: Metadata | undefined; origin: 'external' },
  ) => Promise<unknown>
  readonly context: () => { readonly command: unknown }
  readonly plugin: Plugin
}

const TRAILING = /\/+$/u

/** `basePath`, sinon `relativePath` sous la base, sinon le nom du plugin. */
export const segmentsOf = (
  { basePath, contract: { id }, relativePath }: Plugin,
  base: readonly string[],
): readonly string[] => {
  if (basePath !== undefined) {
    return prefixOf(basePath, id)
  }
  return relativePath === undefined ? [...base, id] : [...base, ...prefixOf(relativePath, id)]
}

const prefixFor = (plugin: Plugin, base: readonly string[]): string =>
  `/${segmentsOf(plugin, base).join('/')}`

export const mountOf = (
  plugin: Plugin,
  options: HttpOptions & { readonly publicUrl?: string | undefined },
): Mount => {
  const path = prefixFor(plugin, prefixOf(basePathOf(options), 'basePath'))
  const publicUrl = options.publicUrl?.replace(TRAILING, '') || null
  return { path, publicUrl, url: publicUrl ? `${publicUrl}${path}` : null }
}

/** Une par plugin : elle tient tout le préfixe. */
export const acceptingOf = (
  receivers: readonly Receiver[],
  base: readonly string[],
): readonly Accepting[] => {
  const taken = new Map<string, string>()
  return receivers.map(({ accept, call, context, plugin }) => {
    const { id } = plugin.contract
    const prefix = prefixFor(plugin, base)
    const other = taken.get(prefix)
    if (other) {
      throw new CompositionError('HTTP_ADDRESS_CONFLICT', `${other} and ${id} at "${prefix}"`)
    }
    taken.set(prefix, id)
    return {
      accept: async (request: RawRequest) =>
        await Reflect.apply(accept, undefined, [context().command, request]),
      prefix,
      run: async ({ caller, input }, metadata) =>
        await call(input, { author: caller, metadata, origin: 'external' }),
    }
  })
}

export const addressesOf = (
  receivers: readonly Receiver[],
  base: readonly string[],
): readonly PublishedAddress[] =>
  receivers.flatMap(({ addresses, plugin }) =>
    addresses.map((address) =>
      Object.freeze({
        ...address,
        path: `${prefixFor(plugin, base)}/${address.path}`,
        plugin: plugin.contract.id,
      }),
    ),
  )
