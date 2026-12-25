/**
 * L'autorisation d'un appel fait au nom de quelqu'un : le plugin dit qui est
 * concerné, l'application décide, et tout le reste est refusé.
 */

/** Une personne, une entreprise ou une application de chez l'hôte. */
export interface Ref {
  readonly id: string
  readonly type: string
}

/** À qui appartient l'objet, et à quel titre. */
export interface Concerned {
  readonly as: string
  readonly ref: Ref
}

export interface AccessRequest {
  readonly action: string
  readonly caller: Ref
  readonly concerned: readonly Concerned[]
}

export type Authorize = (request: AccessRequest) => boolean | Promise<boolean>

type Concerns = readonly Concerned[] | null

/** Ce qu'un plugin dit d'une commande ou d'une requête. */
export interface AccessRule<Received, Input> {
  readonly action: string
  /** `null` : l'objet visé n'existe pas. */
  readonly concerns: (context: Received, input: Input) => Concerns | Promise<Concerns>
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

const isConcerned = (value: unknown): value is readonly Concerned[] =>
  Array.isArray(value) && value.every((entry: Concerned) => isRef(entry.ref))

interface Guarded {
  readonly authorize: Authorize | undefined
  /** Le contexte de lecture du plugin. */
  readonly context: () => unknown
  readonly operation: string
  readonly rule: AccessRule<never, never> | undefined
}

/** Laisse passer ou lève `AccessError` ; la raison reste dans les journaux. */
export const admission =
  ({ authorize, context, operation, rule }: Guarded) =>
  async (caller: Ref | null | undefined, input: unknown): Promise<void> => {
    const refuse = (reason: Refusal): AccessError => {
      console.warn('better-billing: access denied', { caller, operation, reason })
      const error = new AccessError()
      reasons.set(error, reason)
      return error
    }
    if (!(rule && authorize)) {
      throw refuse('closed')
    }
    if (!isRef(caller)) {
      throw refuse('anonymous')
    }
    const concerned: unknown = await Reflect.apply(rule.concerns, undefined, [context(), input])
    if (!isConcerned(concerned)) {
      throw refuse('not-found')
    }
    if ((await authorize({ action: rule.action, caller, concerned })) !== true) {
      throw refuse('refused')
    }
  }
