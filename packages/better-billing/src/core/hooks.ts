/**
 * Les hooks : ce qu'un plugin fait à chaque action des autres. Le cœur dit ce
 * qui s'exécute ; il ne sait pas ce que le plugin en fait.
 */
import type { Ref } from './access.js'
import { AccessError, reasonOf } from './access.js'
import type { DbWriter } from './database/access.js'
import { hookWriterOf } from './database/access.js'
import type { StoreWriter } from './database/port.js'
import type { Clock } from './events/publish.js'
import { inOrder } from './in-order.js'
import type { Plugin } from './plugin.js'

export type ActionKind = 'command' | 'listener' | 'page' | 'query' | 'task' | 'webhook'
export type Effect = 'money' | 'read' | 'write'
export type ActionOrigin = 'application' | 'caller' | 'event' | 'plugin' | 'provider' | 'task'
export type Outcome = 'done' | 'failed' | 'refused'

/** Ce que l'application ajoute à un appel : adresse, identifiant de requête. */
export type Metadata = Readonly<Record<string, unknown>>

interface Facts {
  readonly actor?: Ref | undefined
  readonly effect: Effect
  /** Commun à une demande et à ses appels entre plugins. */
  readonly id: string
  readonly kind: ActionKind
  readonly metadata?: Metadata | undefined
  /** `plugin.fonction`, `plugin.on.Événement` ou `plugin.tâche`. */
  readonly operation: string
  readonly origin: ActionOrigin
}

export interface Action extends Facts {
  readonly target?: Ref | undefined
  /** L'instant présent, donné par l'horloge de l'application. */
  readonly time: string
}

export interface EndedAction extends Action {
  /** Le nombre de transactions validées, donc passées par `beforeCommit`. */
  readonly committed: number
  readonly errorCode?: string | undefined
  readonly outcome: Outcome
}

export interface Hooks<in Received = never> {
  /** Quand l'action est terminée. Son échec est journalisé, rien n'est annulé. */
  readonly after?: (context: Received, action: EndedAction) => Promise<void> | void
  /** Dans la transaction, avant sa validation. Son échec l'annule. */
  readonly beforeCommit?: (tx: DbWriter, action: Action) => Promise<void> | void
}

export interface Announced {
  readonly subject?: string | undefined
}

/** Une action en cours, telle que la base et les appels suivants la voient. */
export interface Running {
  /** Pour le journal seulement : un écouteur ne publie pas au nom de l'auteur. */
  readonly actor?: Ref | undefined
  /** Désigne l'objet visé, quand l'opération le déclare. */
  readonly aim: (target: Ref | null | undefined) => void
  readonly beforeCommit: (tx: StoreWriter, events: readonly Announced[]) => Promise<void>
  /** La transaction passée par `beforeCommit` est validée. */
  readonly committed: () => void
  readonly id: string
  readonly metadata?: Metadata | undefined
}

export interface ActionRequest extends Omit<Facts, 'id'> {
  /** Celui de la demande qui appelle ; un neuf sinon. */
  readonly id?: string | undefined
}

export type Track = <T>(
  request: ActionRequest,
  work: (running: Running | undefined) => Promise<T>,
) => Promise<T>

/** `invoice/inv-12` désigne la facture `inv-12`. */
const subjectRef = ({ subject }: Announced): Ref | undefined => {
  const cut = subject?.indexOf('/') ?? -1
  return subject && cut > 0 && cut < subject.length - 1
    ? { id: subject.slice(cut + 1), type: subject.slice(0, cut) }
    : undefined
}

const codeOf = (error: unknown): string => {
  if (error instanceof AccessError) {
    return reasonOf(error) ?? error.code
  }
  if (!(error instanceof Error)) {
    return 'UNKNOWN'
  }
  return 'code' in error && typeof error.code === 'string' ? error.code : error.name
}

export const trackerOf = (
  plugins: readonly Plugin[],
  contextOf: (plugin: string) => unknown,
  now: Clock,
): Track => {
  const before = plugins.filter((plugin) => plugin.hooks.beforeCommit)
  const after = plugins.filter((plugin) => plugin.hooks.after)
  // Sans hook, une action ne coûte rien de plus.
  if (before.length === 0 && after.length === 0) {
    return async (_request, work) => await work(undefined)
  }

  const ended = async (action: EndedAction) =>
    await inOrder(after, async (plugin) => {
      const { id } = plugin.contract
      try {
        await Reflect.apply(plugin.hooks.after as never, undefined, [contextOf(id), action])
      } catch (error) {
        console.error(`better-billing: ${id} after hook failed on ${action.operation}`, error)
      }
    })

  return async (request, work) => {
    const facts: Facts = { ...request, id: request.id ?? crypto.randomUUID() }
    let declared: Ref | undefined
    let announced: Ref | undefined
    let committed = 0
    const action = (): Action => ({
      ...facts,
      target: declared ?? announced,
      time: now().toISOString(),
    })
    const running: Running = {
      actor: facts.actor,
      aim: (target) => {
        declared = target ?? undefined
      },
      beforeCommit: async (tx, events) => {
        announced ??= events.map(subjectRef).find(Boolean)
        const current = action()
        // L'un après l'autre : la transaction n'a qu'une connexion.
        await inOrder(before, async (plugin) => {
          await plugin.hooks.beforeCommit?.(hookWriterOf(plugin, tx), current)
        })
      },
      committed: () => {
        committed += 1
      },
      id: facts.id,
      metadata: facts.metadata,
    }
    try {
      const result = await work(running)
      await ended({ ...action(), committed, outcome: 'done' })
      return result
    } catch (error) {
      const outcome = error instanceof AccessError ? 'refused' : 'failed'
      await ended({ ...action(), committed, errorCode: codeOf(error), outcome })
      throw error
    }
  }
}
