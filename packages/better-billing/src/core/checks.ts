import { CompositionError } from './errors.js'
import type { Dependency, Plugin } from './plugin.js'

const PLUGIN_ID = /^[a-z][a-zA-Z0-9]*$/u

export const checkId = (id: string): void => {
  if (!PLUGIN_ID.test(id)) {
    throw new CompositionError('PLUGIN_ID_INVALID', id)
  }
}

export const indexPlugins = (plugins: readonly Plugin[]): ReadonlyMap<string, Plugin> => {
  const byId = new Map<string, Plugin>()
  for (const plugin of plugins) {
    const { id } = plugin.contract
    checkId(id)
    if (byId.has(id)) {
      throw new CompositionError('PLUGIN_ID_DUPLICATE', id)
    }
    byId.set(id, plugin)
  }
  return byId
}

const checkVersion = (owner: Plugin, needed: Dependency, by: string): void => {
  if (owner.contract.version !== needed.version) {
    throw new CompositionError(
      'DEPENDENCY_VERSION_MISMATCH',
      `${by} needs ${needed.plugin}@${needed.version}, got @${owner.contract.version}`,
    )
  }
}

/** Identifiants des plugins situés sous `plugin` : ceux qu'il appelle. Écouter n'attend personne. */
const dependenciesOf = (plugin: Plugin, byId: ReadonlyMap<string, Plugin>): readonly string[] => {
  const { id } = plugin.contract
  for (const needed of plugin.requires) {
    if (!byId.has(needed.plugin)) {
      throw new CompositionError('DEPENDENCY_MISSING', `${id} needs ${needed.plugin}`)
    }
  }
  const below = new Set<string>()
  const events = plugin.on.map((listener) => listener.event)
  for (const needed of [...plugin.requires, ...plugin.optional, ...events]) {
    const owner = byId.get(needed.plugin)
    if (owner && needed.plugin !== id) {
      checkVersion(owner, needed, id)
      if (needed.kind !== 'event') {
        below.add(needed.plugin)
      }
    }
  }
  return [...below].sort((a, b) => a.localeCompare(b))
}

/** Plugins rangés dépendances d'abord, sans tenir compte de l'ordre de la liste. */
export const sortByDependencies = (byId: ReadonlyMap<string, Plugin>): readonly Plugin[] => {
  const sorted: Plugin[] = []
  const done = new Set<string>()

  const visit = (id: string, path: readonly string[]): void => {
    if (done.has(id)) {
      return
    }
    if (path.includes(id)) {
      throw new CompositionError('DEPENDENCY_CYCLE', [...path, id].join(' -> '))
    }
    const plugin = byId.get(id)
    if (!plugin) {
      return
    }
    for (const below of dependenciesOf(plugin, byId)) {
      visit(below, [...path, id])
    }
    done.add(id)
    sorted.push(plugin)
  }

  for (const id of [...byId.keys()].sort((a, b) => a.localeCompare(b))) {
    visit(id, [])
  }
  return sorted
}
