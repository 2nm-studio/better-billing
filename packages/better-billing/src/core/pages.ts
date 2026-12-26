/** Une page qu'un plugin sert lui-même, calculée depuis le registre. */
import type { Registry } from './create-billing.js'

export interface PageRequest {
  /** Sans barre finale. */
  readonly basePath: string
  readonly registry: Registry
  /** Ce qui suit un chemin libre, tel que l'adresse l'écrit ; vide sinon. */
  readonly rest: string
}

export interface PageResponse {
  readonly body: string | Uint8Array<ArrayBuffer>
  /** `immutable` : un fichier dont le nom change avec son contenu. */
  readonly cache?: 'immutable' | undefined
  readonly contentType: string
  readonly headers?: Readonly<Record<string, string>> | undefined
}

/**
 * Une page est gardée par une action, ou publique. Publique, elle est servie à
 * n'importe qui : elle ne doit rien contenir de privé.
 */
export type PageDefinition = (
  | {
      /** L'action que la politique doit couvrir. */
      readonly action: string
      readonly public?: never
    }
  | { readonly action?: never; readonly public: true }
) & {
  /** Sous l'adresse du plugin ; le nom de la page si absent, vide pour la racine, `*` à la fin pour tout ce qui suit. */
  readonly path?: string | undefined
  readonly respond: (request: PageRequest) => PageResponse
}

export type Pages = Readonly<Record<string, PageDefinition>>
