import type { Composed } from './registry-panel.js'

/** La composition de l'application serveur, pour le panneau de gauche. */
export const serverComposition = async (): Promise<Composed> => {
  const response = await fetch('/app/composition')
  const { contracts, events, listeners, operations, plugins, tables } = await response.json()
  return {
    contracts: new Map(contracts),
    events: new Map(events),
    listeners,
    operations: new Map(operations),
    plugins,
    tables: new Set(tables),
  }
}
