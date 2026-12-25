/**
 * L'autorisation d'un appel fait au nom de quelqu'un : le plugin nomme l'action
 * et charge l'objet visé, la politique de l'application décide, le reste est refusé.
 */

/** Une personne, une entreprise ou une application de chez l'hôte. */
export interface Ref {
  readonly id: string
  readonly type: string
}

/** Ce qu'une politique reçoit pour décider. */
export interface PolicyRequest {
  readonly action: string
  readonly caller: Ref
  readonly input: Readonly<Record<string, unknown>>
  /** L'objet visé, chargé à la première demande. Son type est celui que vous annoncez. */
  readonly resource: <Resource>() => Promise<Resource>
}

export type Policy = (request: PolicyRequest) => boolean | Promise<boolean>

/** Ce qu'un plugin dit d'une commande ou d'une requête. */
export interface AccessRule<Received, Input> {
  /** Absent : le nom de la fonction, précédé du plugin. */
  readonly action?: string | undefined
  /** L'objet sur lequel on agit, pour les politiques. */
  readonly resource?: ((context: Received, input: Input) => unknown) | undefined
}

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
  /** Le contexte de lecture du plugin. */
  readonly context: () => unknown
  readonly operation: string
  /** La politique de l'action, ou celle par défaut. */
  readonly policy?: Policy | undefined
  readonly rule: (AccessRule<never, never> & { readonly action: string }) | undefined
}

const MISSING = Symbol('missing resource')

/** Chargé une fois, et seulement si la politique le demande. */
const resourceOf = (load: () => unknown) => {
  let loaded: Promise<unknown> | undefined
  return async <Resource>(): Promise<Resource> => {
    loaded ??= Promise.resolve(load())
    const found = await loaded
    if (found === null || found === undefined) {
      throw MISSING
    }
    return found as Resource
  }
}

const judged = async (
  policy: Policy,
  { input, ...asked }: { action: string; caller: Ref; input: unknown },
  resource: PolicyRequest['resource'],
): Promise<Refusal | undefined> => {
  try {
    const allowed = await policy({ ...asked, input: input as PolicyRequest['input'], resource })
    return allowed === true ? undefined : 'refused'
  } catch (error) {
    if (error === MISSING) {
      return 'not-found'
    }
    throw error
  }
}

/** Laisse passer ou lève `AccessError` ; la raison reste dans les journaux. */
export const admission =
  ({ context, operation, policy, rule }: Guarded) =>
  async (caller: Ref | null | undefined, input: unknown): Promise<void> => {
    const refuse = (reason: Refusal): AccessError => {
      console.warn('better-billing: access denied', { caller, operation, reason })
      const error = new AccessError()
      reasons.set(error, reason)
      return error
    }
    if (!(rule && policy)) {
      throw refuse('closed')
    }
    if (!isRef(caller)) {
      throw refuse('anonymous')
    }
    const { action, resource } = rule
    const load = () => resource && Reflect.apply(resource, undefined, [context(), input])
    const refusal = await judged(policy, { action, caller, input }, resourceOf(load))
    if (refusal) {
      throw refuse(refusal)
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
 * La même politique qu'à l'appel, sans rien exécuter ni journaliser.
 * `load` est absent quand l'entrée ne suffit pas à désigner un seul objet.
 */
export const foresee = async ({
  action,
  caller,
  input,
  load,
  policy,
}: Question & {
  readonly caller: Ref
  readonly load: (() => unknown) | 'unsure'
  readonly policy: Policy
}): Promise<Answer> => {
  let needed = false
  const need = (): never => {
    needed = true
    throw NEEDED
  }
  const unread = new Proxy({}, { get: need, has: need, ownKeys: need })
  const resource =
    input === undefined || load === 'unsure'
      ? <Resource>(): Promise<Resource> => Promise.resolve().then(need)
      : resourceOf(load)
  try {
    const refusal = await judged(policy, { action, caller, input: input ?? unread }, resource)
    if (needed) {
      return 'depends'
    }
    return refusal ? 'no' : 'yes'
  } catch (error) {
    if (needed) {
      return 'depends'
    }
    throw error
  }
}
