import type { Authorize, Policy } from '../access.js'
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
  /**
   * L'instant présent, pour les événements, les reprises et `ctx.now()`. Sans
   * elle, l'heure de la machine.
   */
  readonly clock?: (() => Date) | undefined
  readonly database?: DatabaseSettings | undefined
  readonly events?:
    | {
        /**
         * Les attentes avant de relancer un écouteur qui a planté, en secondes,
         * une par échec de suite. La dernière se répète.
         */
        readonly retryDelays?: readonly number[] | undefined
      }
    | undefined
}

/** Ce que `createBilling` et la génération du schéma lisent tous les deux. */
export interface BillingOptions {
  readonly advanced?: AdvancedOptions | undefined
  /** Décide des appels faits par `billing.$as` ; sans elle, ils sont tous refusés. */
  readonly authorize?: Authorize | undefined
  readonly fallback?: Policy | undefined
  readonly plugins: readonly Plugin[]
  /** Une règle par action ; `fallback` pour les autres. */
  readonly policies?: Readonly<Record<string, Policy | undefined>> | undefined
  /** Les noms des tables du cœur, comme le `schema` d'un plugin renomme les siennes. */
  readonly schema?: SchemaOptions | undefined
}
