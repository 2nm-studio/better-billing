import type { Plugin } from '../plugin.js'
import type { SchemaOptions } from './table.js'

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
  /**
   * Où finir le travail après la réponse (`waitUntil` sur Vercel ou Cloudflare).
   * Sans lui, l'appel attend les écouteurs.
   */
  readonly backgroundTasks?: { readonly handler: (task: Promise<unknown>) => void } | undefined
  readonly database?: DatabaseSettings | undefined
}

/** Ce que `createBilling` et la génération du schéma lisent tous les deux. */
export interface BillingOptions {
  readonly advanced?: AdvancedOptions | undefined
  readonly plugins: readonly Plugin[]
  /** Les noms des tables du cœur, comme le `schema` d'un plugin renomme les siennes. */
  readonly schema?: SchemaOptions | undefined
}
