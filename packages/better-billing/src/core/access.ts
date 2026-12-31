import { BillingError } from './billing-error.js'
/**
 * L'autorisation d'un appel fait au nom de quelqu'un : le plugin nomme l'action
 * et charge l'objet visé, la politique de l'application décide, le reste est refusé.
 */

/** Une personne, une entreprise ou une application de chez l'hôte. */
export interface Ref {
  readonly id: string
  readonly type: string
}

/** Ce que la fonction `authorize` reçoit, sous sa forme non typée. */
export interface AccessRequest {
  readonly action: string
  readonly billing: unknown
  readonly caller: Ref
  readonly input: unknown
  /** L'objet visé, déjà chargé ; `undefined` si l'action n'en vise aucun. */
  readonly resource: unknown
}

export type Authorize = (request: never) => boolean | Promise<boolean>

/** Un jeton qui vaut droit d'agir : vérifié par le plugin, sans `authorize`. */
export interface TokenRule<Received> {
  /** L'en-tête HTTP qui le porte. */
  readonly header: string
  /** Rend le porteur à inscrire au journal, ou rien si le jeton n'ouvre pas cet appel. */
  readonly verify: (
    context: Received,
    token: string,
    input: unknown,
  ) => Ref | undefined | Promise<Ref | undefined>
}

/** Ce qu'un plugin dit d'une commande ou d'une requête. */
export interface AccessRule<Received, Input> {
  /** Absent : le nom de la fonction, précédé du plugin. */
  readonly action?: string | undefined
  /**
   * L'objet sur lequel on agit. `null` ou `undefined` : introuvable.
   * `NO_RESOURCE` : cet appel n'en vise aucun.
   */
  readonly resource?: ((context: Received, input: Input) => unknown) | undefined
  readonly token?: TokenRule<Received> | undefined
}

export const NO_RESOURCE: unique symbol = Symbol('no resource')
export type NoResource = typeof NO_RESOURCE

/** Une seule réponse au refus : elle ne dit pas si l'objet existe. */
export class AccessError extends Error {
  override readonly name = 'AccessError'
  readonly code = 'ACCESS_DENIED'

  constructor() {
    super('ACCESS_DENIED: not found')
  }
}

type Refusal = 'closed' | 'anonymous' | 'not-found' | 'refused'

/** La raison d'un refus, gardée à part : l'erreur ne la montre pas. */
const reasons = new WeakMap<AccessError, Refusal>()

export const reasonOf = (error: AccessError): Refusal | undefined => reasons.get(error)

const filled = (value: unknown): boolean => typeof value === 'string' && value !== ''

/** Un identifiant vide ou absent ne désigne personne. */
export const isRef = (value: unknown): value is Ref =>
  typeof value === 'object' &&
  value !== null &&
  'id' in value &&
  'type' in value &&
  filled(value.id) &&
  filled(value.type)

interface Guarded {
  readonly authorize: () => Authorize | undefined
  readonly billing: () => unknown
  /** Le contexte de lecture du plugin. */
  readonly context: () => unknown
  readonly operation: string
  readonly rule: (AccessRule<never, never> & { readonly action: string }) | undefined
}

const MISSING = Symbol('missing resource')

/** Une erreur métier en cherchant l'objet vaut « introuvable » : elle ne renseigne pas. */
const loaded = async (load: () => unknown): Promise<unknown> => {
  try {
    const found = await load()
    if (found === NO_RESOURCE) {
      return
    }
    return found ?? MISSING
  } catch (error) {
    if (error instanceof BillingError) {
      return MISSING
    }
    throw error
  }
}

const ask = async (authorize: Authorize, request: AccessRequest): Promise<boolean> =>
  (await Reflect.apply(authorize, undefined, [request])) === true

let warned = false

export const admission =
  ({ authorize, billing, context, operation, rule }: Guarded) =>
  async (caller: Ref | null | undefined, input: unknown): Promise<void> => {
    const refuse = (reason: Refusal): never => {
      console.warn('better-billing: access denied', { caller, operation, reason })
      const error = new AccessError()
      reasons.set(error, reason)
      throw error
    }
    if (!rule) {
      return refuse('closed')
    }
    if (!isRef(caller)) {
      return refuse('anonymous')
    }
    const decide = authorize()
    if (!decide) {
      if (!warned) {
        warned = true
        console.warn('better-billing: no authorize function is registered')
      }
      return refuse('refused')
    }
    const resource = rule.resource
      ? await loaded(() =>
          Reflect.apply(rule.resource ?? (() => undefined), undefined, [context(), input]),
        )
      : undefined
    if (resource === MISSING) {
      return refuse('not-found')
    }
    const request = { action: rule.action, billing: billing(), caller, input, resource }
    if (!(await ask(decide, request))) {
      return refuse('refused')
    }
  }

/** Ce que l'on aurait le droit de faire. `depends` : il faut l'entrée pour le dire. */
export type Answer = 'depends' | 'no' | 'yes'

export interface Question {
  readonly action: string
  readonly input?: Readonly<Record<string, unknown>> | undefined
}

const NEEDED = Symbol('input needed')

/**
 * La même décision qu'à l'appel, sans rien exécuter ni journaliser.
 * `load` est absent quand l'entrée ne suffit pas à désigner un seul objet.
 */
export const foresee = async ({
  action,
  authorize,
  billing,
  caller,
  input,
  load,
}: Question & {
  readonly authorize: Authorize
  readonly billing: unknown
  readonly caller: Ref
  readonly load: (() => unknown) | 'unsure' | undefined
}): Promise<Answer> => {
  let needed = false
  const need = (): never => {
    needed = true
    throw NEEDED
  }
  const unread = new Proxy({}, { get: need, has: need, ownKeys: need })
  let resource: unknown
  if (load === 'unsure' || (load && input === undefined)) {
    resource = unread
  } else if (load) {
    resource = await loaded(load)
  }
  if (resource === MISSING) {
    return 'no'
  }
  try {
    const request = { action, billing, caller, input: input ?? unread, resource }
    const allowed = await ask(authorize, request)
    if (needed) {
      return 'depends'
    }
    return allowed ? 'yes' : 'no'
  } catch (error) {
    if (needed) {
      return 'depends'
    }
    throw error
  }
}
