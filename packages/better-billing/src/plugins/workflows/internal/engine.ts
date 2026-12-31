/**
 * Créer un parcours, réserver l'étape due, l'exécuter hors transaction, noter le résultat.
 */
import type { Context, Row, TransactionWriter } from '../../../core/index.js'
import { BillingError } from '../../../core/index.js'
import type { Workflow } from '../contract/definition.js'
import { parse } from '../contract/definition.js'
import { runsTable, stepsTable, WorkflowRunFailed } from '../contract/index.js'
import { inOrder } from './in-order.js'
import { dueAt } from './time.js'

/** Au-delà, l'étape est tenue pour abandonnée en route : un serveur est tombé. */
const LEASE_MS = 60_000
/** Une étape qui échoue encore une semaine après sa date ne sera plus tentée. */
const GIVE_UP_MS = 7 * 86_400_000
const MAX_ERROR = 500
const MAX_STEPS = 100
const MAX_DUE = 500

/** Réveille une étape à sa date ; `workflows.advance` rattrape un réveil perdu. */
export interface WorkflowDriver {
  readonly schedule: (wakeUp: { readonly runAt: Date; readonly stepId: string }) => Promise<void>
}

export interface Engine {
  readonly definitions: ReadonlyMap<string, Workflow>
  readonly driver: WorkflowDriver | undefined
}

export interface StartRequest {
  readonly anchorOn?: string | undefined
  readonly input: unknown
  readonly key: string
  readonly workflow: string
}

type Run = Row<(typeof runsTable)['fields']>
type StepRow = Row<(typeof stepsTable)['fields']>

export interface StepReport {
  readonly message?: string
  readonly outcome: 'done' | 'skipped' | 'ignored' | 'failed'
}

const definitionOf = ({ definitions }: Engine, id: string): Workflow => {
  const definition = definitions.get(id)
  if (!definition) {
    throw new BillingError('WORKFLOW_UNKNOWN', `no workflow is called ${id}`)
  }
  return definition
}

const pendingOf = async (tx: TransactionWriter, runId: string): Promise<readonly StepRow[]> =>
  await tx.list(stepsTable, {
    limit: MAX_STEPS,
    sortBy: { direction: 'asc', field: 'dueAt' },
    where: { runId, status: 'pending' },
  })

const finish = async (tx: TransactionWriter, runId: string): Promise<void> => {
  if ((await tx.count(stepsTable, { runId, status: 'pending' })) === 0) {
    await tx.updateMany(runsTable, {
      set: { status: 'done' },
      where: { id: runId, status: 'running' },
    })
  }
}

/** Une étape jamais tentée est sautée ; une étape qui échouait est abandonnée, et dite. */
const drop = async (tx: TransactionWriter, run: Run, step: StepRow): Promise<void> => {
  const failed = step.error !== null
  await tx.updateMany(stepsTable, {
    set: { lockedUntil: null, status: failed ? 'failed' : 'skipped' },
    where: { id: step.id },
  })
  if (failed) {
    await tx.publish(WorkflowRunFailed, {
      error: step.error ?? '',
      key: run.key,
      runId: run.id,
      step: step.step,
      workflow: run.workflow,
    })
  }
}

const locked = ({ lockedUntil }: StepRow, now: Date): boolean =>
  lockedUntil !== null && Date.parse(lockedUntil) > now.getTime()

/** Seule la dernière étape due part : les rappels manqués n'arrivent pas en rafale. */
const claim = async (ctx: Context, engine: Engine, runId: string) =>
  await ctx.transaction(async (tx) => {
    const run = await tx.find(runsTable, { id: runId, status: 'running' })
    if (!run) {
      return
    }
    const now = ctx.now()
    const due = (await pendingOf(tx, runId)).filter((one) => Date.parse(one.dueAt) <= +now)
    const latest = due.at(-1)
    if (!latest) {
      return
    }
    await inOrder(
      due.slice(0, -1).filter((earlier) => !locked(earlier, now)),
      async (earlier) => await drop(tx, run, earlier),
    )
    if (locked(latest, now)) {
      return
    }
    const step = engine.definitions.get(run.workflow)?.steps.find((one) => one.id === latest.step)
    const expired = latest.error !== null && +now - Date.parse(latest.dueAt) >= GIVE_UP_MS
    if (!step || expired) {
      await drop(tx, run, latest)
      await finish(tx, runId)
      return
    }
    const attempts = latest.attempts + 1
    await tx.updateMany(stepsTable, {
      set: { attempts, lockedUntil: new Date(+now + LEASE_MS).toISOString() },
      where: { id: latest.id },
    })
    return { attempts, run, row: latest, step }
  })

/** Exécute l'étape due d'un parcours, s'il y en a une. */
const advanceRun = async (ctx: Context, engine: Engine, runId: string) => {
  const claimed = await claim(ctx, engine, runId)
  if (!claimed) {
    return
  }
  const { attempts, row, run, step } = claimed
  // Une étape reprise par un autre ne note plus rien.
  const mine = { attempts, id: row.id, status: 'pending' } as const
  let report: StepReport
  try {
    const definition = definitionOf(engine, run.workflow)
    const input = parse(definition.id, definition.input, run.input)
    const values = { input, key: `${run.id}:${step.id}` }
    const result: unknown = await Reflect.apply(step.run, undefined, [ctx, values])
    report = { outcome: result === 'skipped' ? 'skipped' : 'done' }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    report = { message: message.slice(0, MAX_ERROR), outcome: 'failed' }
  }
  await ctx.transaction(async (tx) => {
    const { message, outcome } = report
    await tx.updateMany(stepsTable, {
      set:
        outcome === 'failed'
          ? { error: message ?? '', lockedUntil: null }
          : {
              doneAt: ctx.now().toISOString(),
              error: null,
              lockedUntil: null,
              status: outcome === 'skipped' ? 'skipped' : 'done',
            },
      where: mine,
    })
    await finish(tx, run.id)
  })
  return { report, stepId: row.id }
}

interface WakeUp {
  readonly runAt: Date
  readonly stepId: string
}

const create = async (
  tx: TransactionWriter,
  now: Date,
  definition: Workflow,
  { anchorOn, input, key }: StartRequest,
) => {
  const found = await tx.find(runsTable, { key, workflow: definition.id })
  if (found) {
    return { created: false, runId: found.id, wakeUps: [] }
  }
  const run = await tx.create(runsTable, {
    anchorOn: anchorOn ?? null,
    createdAt: now.toISOString(),
    input: definition.prepare({ input, key }).input,
    key,
    status: 'running',
    version: definition.version,
    workflow: definition.id,
  })
  const wakeUps: WakeUp[] = []
  await inOrder(definition.steps, async ({ id, offsetDays }) => {
    const runAt = dueAt({ anchorOn, now, offsetDays }, definition.at)
    const row = await tx.create(stepsTable, {
      attempts: 0,
      dueAt: runAt.toISOString(),
      runId: run.id,
      status: runAt < now ? 'skipped' : 'pending',
      step: id,
    })
    if (runAt >= now) {
      wakeUps.push({ runAt, stepId: row.id })
    }
  })
  await finish(tx, run.id)
  return { created: true, runId: run.id, wakeUps }
}

const scheduleAll = async ({ driver }: Engine, wakeUps: readonly WakeUp[]): Promise<void> => {
  if (!driver) {
    return
  }
  await Promise.all(
    wakeUps.map(async (wakeUp) => {
      try {
        await driver.schedule(wakeUp)
      } catch (error) {
        console.error('better-billing: a workflow step could not be scheduled', error)
      }
    }),
  )
}

export const start = async (ctx: Context, engine: Engine, request: StartRequest) => {
  const definition = definitionOf(engine, request.workflow)
  const { created, runId, wakeUps } = await ctx.transaction(
    async (tx) => await create(tx, ctx.now(), definition, request),
  )
  // Ce qui est dû maintenant part avant la réponse : le moteur n'a que la suite à réveiller.
  if (created) {
    await advanceRun(ctx, engine, runId)
  }
  const now = ctx.now()
  await scheduleAll(
    engine,
    wakeUps.filter(({ runAt }) => runAt > now),
  )
  return { created, runId }
}

const stopIn = async (tx: TransactionWriter, key: string, workflow: string): Promise<boolean> => {
  const run = await tx.find(runsTable, { key, status: 'running', workflow })
  if (!run) {
    return false
  }
  await tx.updateMany(stepsTable, {
    set: { lockedUntil: null, status: 'skipped' },
    where: { runId: run.id, status: 'pending' },
  })
  await tx.updateMany(runsTable, { set: { status: 'stopped' }, where: { id: run.id } })
  return true
}

export const stop = async (ctx: Context, key: string, workflow: string) =>
  await ctx.transaction(async (tx) => await stopIn(tx, key, workflow))

/**
 * Tout ce qu'un événement change, en une seule transaction : le cœur n'en permet pas
 * deux. Les étapes dues tout de suite partent au réveil du moteur ou à la passe suivante.
 */
export const apply = async (
  ctx: Context,
  engine: Engine,
  stops: readonly { readonly key: string; readonly workflow: string }[],
  starts: readonly StartRequest[],
): Promise<void> => {
  if (stops.length === 0 && starts.length === 0) {
    return
  }
  const wakeUps = await ctx.transaction(async (tx) => {
    await inOrder(stops, async ({ key, workflow }) => await stopIn(tx, key, workflow))
    const planned: WakeUp[] = []
    await inOrder(starts, async (request) => {
      const definition = definitionOf(engine, request.workflow)
      planned.push(...(await create(tx, ctx.now(), definition, request)).wakeUps)
    })
    return planned
  })
  await scheduleAll(engine, wakeUps)
}

export const runStep = async (
  ctx: Context,
  engine: Engine,
  stepId: string,
): Promise<StepReport> => {
  const step = await ctx.db.find(stepsTable, { id: stepId })
  if (step?.status !== 'pending' || Date.parse(step.dueAt) > ctx.now().getTime()) {
    return { outcome: 'ignored' }
  }
  const advanced = await advanceRun(ctx, engine, step.runId)
  return advanced?.stepId === stepId ? advanced.report : { outcome: 'ignored' }
}

export const advance = async (ctx: Context, engine: Engine): Promise<void> => {
  const due = await ctx.db.list(stepsTable, {
    limit: MAX_DUE,
    sortBy: { direction: 'asc', field: 'dueAt' },
    where: { dueAt: { lte: ctx.now().toISOString() }, status: 'pending' },
  })
  // Un parcours à la fois, sans noyer les moteurs d'envoi.
  await inOrder(
    new Set(due.map((step) => step.runId)),
    async (runId) => await advanceRun(ctx, engine, runId),
  )
}
