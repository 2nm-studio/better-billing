/** `auditor` : le journal des actions de tous les plugins. */
import type {
  Action,
  DbWriter,
  EndedAction,
  MountOptions,
  SchemaOptions,
} from '../../core/index.js'
import { definePlugin } from '../../core/index.js'
import {
  AuditRecorded,
  auditEntries,
  auditorApi,
  getAuditEntry,
  listAuditEntries,
} from './contract/index.js'

export type { AuditEntry } from './contract/index.js'

const contract = auditorApi.define([getAuditEntry, listAuditEntries, AuditRecorded])

export interface AuditorOptions extends MountOptions {
  /** Les actions à ne pas enregistrer : `plugin.fonction`, ou `plugin.*`. */
  readonly ignore?: readonly string[] | undefined
  /**
   * Publier `AuditRecorded`, pour y réagir. Absent : rien n'est publié.
   * `{}` publie tout ce qui est noté et vient d'une personne, de l'application
   * ou d'un prestataire.
   */
  readonly publish?:
    | {
        readonly effects?: readonly EndedAction['effect'][] | undefined
        readonly outcomes?: readonly EndedAction['outcome'][] | undefined
      }
    | undefined
  /** Enregistrer aussi les lectures réussies. */
  readonly reads?: boolean | undefined
}

/** Ce que la bibliothèque déclenche elle-même n'est jamais publié : sinon, une boucle. */
const OUTSIDE: ReadonlySet<EndedAction['origin']> = new Set(['application', 'caller', 'external'])

const matches = (pattern: string, operation: string): boolean =>
  pattern.endsWith('.*') ? operation.startsWith(pattern.slice(0, -1)) : operation === pattern

const entryOf = (action: Action) => ({
  actionId: action.id,
  effect: action.effect,
  kind: action.kind,
  operation: action.operation,
  origin: action.origin,
  time: action.time,
  ...(action.actor && { actorId: action.actor.id, actorType: action.actor.type }),
  ...(action.metadata && { metadata: action.metadata }),
  ...(action.target && { targetId: action.target.id, targetType: action.target.type }),
})

const dataOf = (action: EndedAction) => ({
  actionId: action.id,
  actorId: action.actor?.id ?? null,
  actorType: action.actor?.type ?? null,
  effect: action.effect,
  errorCode: action.errorCode ?? null,
  kind: action.kind,
  operation: action.operation,
  origin: action.origin,
  outcome: action.outcome,
  targetId: action.target?.id ?? null,
  targetType: action.target?.type ?? null,
  time: action.time,
})

const subjectOf = ({ target }: EndedAction) => target && { subject: `${target.type}/${target.id}` }

const write = async (tx: DbWriter, action: Action): Promise<void> => {
  await tx.create(auditEntries, { ...entryOf(action), outcome: 'done' })
}

const access = { action: 'auditor.read' } as const

export const auditor = <const Schema extends SchemaOptions = Record<never, never>>({
  schema,
  basePath,
  relativePath,
  ignore = [],
  publish,
  reads = false,
}: AuditorOptions & {
  readonly schema?: Schema | undefined
} = {}) => {
  const ignored = ({ operation }: Action): boolean =>
    ignore.some((pattern) => matches(pattern, operation))

  /** Ce qui n'a pas été écrit avec une transaction : refus, échec, lecture. */
  const kept = (action: EndedAction): boolean => {
    if (ignored(action)) {
      return false
    }
    if (action.outcome !== 'done') {
      return true
    }
    return action.committed === 0 && (reads || action.effect !== 'read')
  }

  const published = (action: EndedAction): boolean =>
    publish !== undefined &&
    !ignored(action) &&
    OUTSIDE.has(action.origin) &&
    (publish.outcomes?.includes(action.outcome) ?? true) &&
    (publish.effects?.includes(action.effect) ?? true) &&
    // Ce qui n'est pas noté n'est pas publié.
    (action.outcome !== 'done' || action.committed > 0 || reads || action.effect !== 'read')

  return definePlugin(contract, {
    basePath,
    relativePath,
    schema,
    hooks: {
      after: async (ctx, action) => {
        const record = kept(action)
        const tell = published(action)
        if (!(record || tell)) {
          return
        }
        await ctx.transaction(async (tx) => {
          if (record) {
            await tx.create(auditEntries, {
              ...entryOf(action),
              outcome: action.outcome,
              ...(action.errorCode && { errorCode: action.errorCode }),
            })
          }
          if (tell) {
            await tx.publish(AuditRecorded, dataOf(action), subjectOf(action))
          }
        })
      },
      beforeCommit: async (tx, action) => {
        if (!ignored(action)) {
          await write(tx, action)
        }
      },
    },
    queries: {
      get: {
        access,
        handler: async (ctx, { id }) => await ctx.db.find(auditEntries, { id }),
        http: true,
      },
      list: {
        access,
        handler: async (ctx, { from, limit, offset, to, ...equal }) => {
          const time = { ...(from && { gte: from }), ...(to && { lt: to }) }
          const rows = await ctx.db.list(auditEntries, {
            limit,
            offset,
            sortBy: { direction: 'desc', field: 'time' },
            where: {
              ...Object.fromEntries(
                Object.entries(equal).filter(([, value]) => value !== undefined),
              ),
              ...((from || to) && { time }),
            },
          })
          return [...rows]
        },
        http: true,
      },
    },
    tables: [auditEntries],
  })
}
