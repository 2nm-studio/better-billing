/** Les lignes que le cœur doit trouver avant d'ouvrir une transaction. */
import { isUniqueViolation } from '../../adapters/unique.js'
import type { Store, Values } from './port.js'

export const createOnce = async (
  store: Store,
  model: string,
  where: Values,
  values: () => Promise<Values> | Values,
): Promise<void> => {
  if (await store.find(model, where)) {
    return
  }
  const row = await values()
  try {
    await store.transaction(async (tx) => {
      await tx.create(model, row)
    })
  } catch (error) {
    // Un autre serveur l'a créée entre-temps.
    if (!isUniqueViolation(error)) {
      throw error
    }
  }
}

/** Une fois par clé et par instance ; un échec sera retenté. */
export const onceEach = (run: (key: string) => Promise<void>): ((key: string) => Promise<void>) => {
  const ready = new Set<string>()
  return async (key) => {
    if (!ready.has(key)) {
      await run(key)
      ready.add(key)
    }
  }
}
