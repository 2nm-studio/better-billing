import type { Plugin } from '../plugin.js'

/**
 * Qui crée les identifiants : absent, la bibliothèque ; `uuid` et `serial`, la
 * base ; `false`, une valeur par défaut de l'application ; sinon sa fonction.
 */
export type GenerateId =
  ((input: { readonly model: string }) => string | false) | false | 'serial' | 'uuid'

export interface DatabaseSettings {
  readonly generateId?: GenerateId | undefined
  /** `false` : le schéma de l'ORM n'est pas vérifié au démarrage. */
  readonly validateSchema?: boolean | undefined
}

export interface AdvancedOptions {
  readonly database?: DatabaseSettings | undefined
}

/** Ce que `createBilling` et la génération du schéma lisent tous les deux. */
export interface BillingOptions {
  readonly advanced?: AdvancedOptions | undefined
  readonly plugins: readonly Plugin[]
}
