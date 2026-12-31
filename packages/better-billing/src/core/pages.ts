/** Une page qu'un plugin sert lui-même, calculée depuis le registre. */
import type { Answer, Question } from './access.js'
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

/** Les fonctions, au nom de celui qui demande la page : `authorize` s'applique à chacune. */
export interface ServedBilling {
  /** Une fonction par son nom, `invoicing.list` ; refusée, elle lève `AccessError`. */
  readonly call: (operation: string, input: unknown) => Promise<unknown>
  readonly can: (questions: readonly Question[]) => Promise<readonly Answer[]>
}

/** Une page servie sur requête : écrans rendus sur le serveur, formulaires. */
export interface ServedRequest extends PageRequest {
  /** L'adresse de la page, sans barre finale : ce qui précède `rest`. */
  readonly address: string
  readonly billing: ServedBilling
  readonly request: Request
}

/**
 * Une page est gardée par une action, ou publique. Publique, elle est servie à
 * n'importe qui : elle ne doit rien contenir de privé.
 */
/** Ce qu'on refuse : personne n'est connecté, ou la politique dit non. */
export interface PageRefusal extends PageRequest {
  readonly status: 401 | 404
}

export type PageDefinition = {
  /** Sous l'adresse du plugin ; le nom de la page si absent, vide pour la racine, `*` à la fin pour tout ce qui suit. */
  readonly path?: string | undefined
} & (
  | ((
      | {
          /** L'action que la politique doit couvrir. */
          readonly action: string
          readonly public?: never
          readonly refused?: Refused | undefined
        }
      | { readonly action?: never; readonly public: true; readonly refused?: never }
    ) & { readonly respond: (request: PageRequest) => PageResponse; readonly serve?: never })
  | {
      /** Toujours gardée : elle agit au nom de l'appelant. */
      readonly action: string
      readonly public?: never
      /** Ce qu'un navigateur voit quand la page lui est refusée ; du JSON sinon. */
      readonly refused?: Refused | undefined
      readonly respond?: never
      /** Répond à `GET` et à `POST`. */
      readonly serve: (request: ServedRequest) => Promise<Response>
    }
)

/**
 * Forme stockée, comme un traitement : `definePlugin` donne au contexte son type.
 * Le cœur l'appelle avec `Reflect.apply`.
 */
export type Refused = (context: never, refusal: PageRefusal) => PageResponse | Promise<PageResponse>

export type Pages = Readonly<Record<string, PageDefinition>>

/** Le contexte de `refused` : celui d'une lecture du plugin. */
export type TypedPages<Ctx> = Readonly<
  Record<
    string,
    {
      readonly refused?:
        | ((context: Ctx, refusal: PageRefusal) => PageResponse | Promise<PageResponse>)
        | undefined
    }
  >
>
