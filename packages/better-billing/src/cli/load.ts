/** Exécuter le `billing.ts` de l'application pour lire son registre. */
import { createJiti } from 'jiti'
import type { Registry } from '../core/index.js'

export interface Loaded {
  readonly $registry: Registry
}

const isBilling = (value: unknown): value is Loaded =>
  typeof value === 'object' && value !== null && '$registry' in value

export const loadBilling = async (
  file: string,
): Promise<{ readonly billing: Loaded; readonly named: boolean }> => {
  // `jiti` lit le TypeScript, les imports en `.js` et les `paths` du tsconfig.
  const jiti = createJiti(file, { interopDefault: false, moduleCache: false, tsconfigPaths: true })
  const exported = await jiti.import<Record<string, unknown>>(file)
  if (isBilling(exported.billing)) {
    return { billing: exported.billing, named: true }
  }
  if (isBilling(exported.default)) {
    return { billing: exported.default, named: false }
  }
  throw new Error(`${file} must export \`billing\``)
}
