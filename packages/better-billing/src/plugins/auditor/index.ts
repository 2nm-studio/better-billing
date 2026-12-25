/** `auditor` : le journal des actions de tous les plugins. */
import type { Action, DbWriter, EndedAction, MountOptions } from '../../core/index.js'
import { definePlugin } from '../../core/index.js'
import { auditEntries, auditorApi, getAuditEntry, listAuditEntries } from './contract/index.js'

export type { AuditEntry } from './contract/index.js'

const contract = auditorApi.define([getAuditEntry, listAuditEntries])

export interface AuditorOptions extends MountOptions {
  /** Les actions à ne pas enregistrer : `plugin.fonction`, ou `plugin.*`. */
  readonly ignore?: readonly string[] | undefined
  /** Enregistrer aussi les lectures réussies. */
  readonly reads?: boolean | undefined
}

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

const write = async (tx: DbWriter, action: Action): Promise<void> => {
  await tx.create(auditEntries, { ...entryOf(action), outcome: 'done' })
}

const access = { action: 'auditor.read' }

export const auditor = ({ basePath, ignore = [], reads = false }: AuditorOptions = {}) => {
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

  return definePlugin(contract, {
    basePath,
    hooks: {
      after: async (ctx, action) => {
        if (kept(action)) {
          await ctx.transaction(async (tx) => {
            await tx.create(auditEntries, {
              ...entryOf(action),
              outcome: action.outcome,
              ...(action.errorCode && { errorCode: action.errorCode }),
            })
          })
        }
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
