/** `workflows` : des actions à dates différentes, arrêtées quand elles ne servent plus. */
import type {
  CloudEvent,
  Context,
  Listener,
  MountOptions,
  SchemaOptions,
} from '../../core/index.js'
import { BillingError, definePlugin } from '../../core/index.js'
import type { When, Workflow } from './contract/definition.js'
import {
  describeWorkflows,
  getRun,
  listRuns,
  runStep,
  runsTable,
  startWorkflow,
  stepsTable,
  stopWorkflow,
  WorkflowRunFailed,
  workflowsApi,
} from './contract/index.js'
import type { Engine, StartRequest, WorkflowDriver } from './internal/engine.js'
import { advance, apply, start, stop, runStep as wake } from './internal/engine.js'
import { inOrder } from './internal/in-order.js'

export type { Start, Step, StepContext, TypedStep, When, Workflow } from './contract/definition.js'
export { defineWorkflow, when } from './contract/definition.js'
export type { WorkflowDriver } from './internal/engine.js'

const contract = workflowsApi.define([
  startWorkflow,
  stopWorkflow,
  runStep,
  getRun,
  listRuns,
  describeWorkflows,
  WorkflowRunFailed,
])

const eventKey = ({ event }: When): string => `${event.type}.v${event.eventVersion}`

/** Ce qu'un événement arrête et fait démarrer, tous workflows confondus. */
const readAll = async (engine: Engine, ctx: Context, received: CloudEvent<never>, type: string) => {
  const stops: { key: string; workflow: string }[] = []
  const starts: StartRequest[] = []
  const heard = (one: When) => eventKey(one) === type
  const read = async <Result>(one: When<Result>): Promise<Awaited<Result>> =>
    await Reflect.apply(one.read, undefined, [ctx, received])
  // Dans l'ordre des définitions.
  await inOrder(engine.definitions.values(), async (definition) => {
    await inOrder(definition.stop.filter(heard), async (one) => {
      const key = await read(one)
      if (key) {
        stops.push({ key, workflow: definition.id })
      }
    })
    await inOrder(definition.start.filter(heard), async (one) => {
      const request = await read(one)
      if (request) {
        starts.push({ ...request, workflow: definition.id })
      }
    })
  })
  return { starts, stops }
}

/** Le cœur veut un seul écouteur par événement : il sert tous les workflows. */
const listenersOf = (engine: Engine): Listener<Context>[] => {
  const heard = new Map<string, When['event']>()
  for (const { start: starts, stop: stops } of engine.definitions.values()) {
    for (const one of [...starts, ...stops]) {
      heard.set(eventKey(one), one.event)
    }
  }
  return [...heard].map(([type, event]) => ({
    event,
    handler: async (ctx: Context, received: CloudEvent<never>) => {
      // Tout se lit avant d'écrire : un appel à un autre plugin reste hors transaction.
      const { starts, stops } = await readAll(engine, ctx, received, type)
      await apply(ctx, engine, stops, starts)
    },
  }))
}

const usedBy = <const Definitions extends readonly Workflow[]>(
  definitions: Definitions,
): readonly Definitions[number]['uses'][number][] => [
  ...new Set(
    definitions.flatMap((one): readonly Definitions[number]['uses'][number][] => one.uses),
  ),
]

/** Lire les parcours : réservé à qui les suit. */
const reading = { action: 'workflows.read' } as const
const managing = { action: 'workflows.manage' } as const

export const workflows = <
  const Definitions extends readonly Workflow[],
  const Schema extends SchemaOptions = Record<never, never>,
>(
  definitions: Definitions,
  {
    basePath,
    driver,
    relativePath,
    schema,
  }: MountOptions & {
    readonly driver?: WorkflowDriver | undefined
    readonly schema?: Schema | undefined
  } = {},
) => {
  const byId = new Map<string, Workflow>(definitions.map((one) => [one.id, one]))
  if (byId.size !== definitions.length) {
    throw new BillingError('WORKFLOW_INVALID', 'two workflows have the same id')
  }
  const engine: Engine = { definitions: byId, driver }

  return definePlugin(contract, {
    basePath,
    relativePath,
    schema,
    commands: {
      runStep: {
        access: managing,
        target: ({ stepId }) => ({ id: stepId, type: 'workflow-step' }),
        handler: async (ctx, { stepId }) => await wake(ctx, engine, stepId),
      },
      start: {
        access: managing,
        target: ({ key, workflow }) => ({ id: `${workflow}/${key}`, type: 'workflow' }),
        handler: async (ctx, input) => await start(ctx, engine, input),
      },
      stop: {
        access: managing,
        target: ({ key, workflow }) => ({ id: `${workflow}/${key}`, type: 'workflow' }),
        handler: async (ctx, { key, workflow }) => ({
          stopped: await stop(ctx, key, workflow),
        }),
      },
    },
    on: listenersOf(engine),
    queries: {
      describe: {
        access: reading,
        handler: () =>
          definitions.map((one) => ({
            id: one.id,
            start: one.start.map(eventKey),
            steps: one.steps.map(({ description, id, offsetDays, title }) => ({
              ...(description && { description }),
              id,
              offsetDays,
              ...(title && { title }),
            })),
            stop: one.stop.map(eventKey),
            version: one.version,
          })),
      },
      getRun: {
        access: reading,
        handler: async (ctx, { key, workflow }) => {
          const run = await ctx.db.find(runsTable, { key, workflow })
          if (!run) {
            return null
          }
          const steps = await ctx.db.list(stepsTable, {
            limit: 100,
            sortBy: { direction: 'asc', field: 'dueAt' },
            where: { runId: run.id },
          })
          return { ...run, steps: [...steps] }
        },
      },
      listRuns: {
        access: reading,
        handler: async (ctx, { limit, offset, status }) => [
          ...(await ctx.db.list(runsTable, {
            limit,
            ...(offset !== undefined && { offset }),
            sortBy: { direction: 'desc', field: 'createdAt' },
            ...(status && { where: { status } }),
          })),
        ],
      },
    },
    requires: usedBy(definitions),
    tables: [runsTable, stepsTable],
    tasks: {
      advance: { cron: '*/15 * * * *', handler: async (ctx) => await advance(ctx, engine) },
    },
  })
}
