/** Une page qu'un plugin sert lui-même, calculée depuis le registre. */
import type { Registry } from './create-billing.js'

export interface PageRequest {
  /** Sans barre finale. */
  readonly basePath: string
  readonly registry: Registry
}

export interface PageResponse {
  readonly body: string
  readonly contentType: string
}

export interface PageDefinition {
  /** L'action que la politique doit couvrir. */
  readonly action: string
  /** Sous `basePath/plugin` ; le nom de la page si absent, vide pour la racine. */
  readonly path?: string | undefined
  readonly respond: (request: PageRequest) => PageResponse
}

export type Pages = Readonly<Record<string, PageDefinition>>
