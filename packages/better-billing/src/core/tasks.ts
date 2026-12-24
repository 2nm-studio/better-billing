/**
 * Les tâches planifiées : un module les déclare, l'application branche le moteur
 * qui tient l'horloge. Le cœur ne lit pas l'expression cron et ne garde rien.
 */
import { CompositionError } from './errors.js'

/** Ce qu'un module doit faire à heure fixe. */
export interface TaskDefinition<Received> {
  readonly cron: string
  readonly handler: (context: Received) => Promise<void> | void
  /** `UTC` si absent. */
  readonly timeZone?: string | undefined
}

/** Ce que le moteur reçoit d'une tâche. */
export interface ScheduledTask {
  readonly cron: string
  /** `module.tâche`. */
  readonly name: string
  readonly timeZone: string
}

export type TaskReport =
  { readonly outcome: 'done' } | { readonly message: string; readonly outcome: 'failed' }

/** Ce qu'un moteur doit savoir faire. `run` rejette quand la tâche échoue. */
export interface Scheduler {
  readonly schedule: (task: ScheduledTask, run: () => Promise<void>) => Promise<void> | void
}

/** Une tâche et son travail. */
export interface Runnable {
  readonly run: () => Promise<unknown>
  readonly task: ScheduledTask
}

export const tasksOf = (runnables: readonly Runnable[]) => {
  const byName = new Map<string, Runnable>()
  for (const runnable of runnables) {
    const { name } = runnable.task
    if (byName.has(name)) {
      throw new CompositionError('OPERATION_NAME_CONFLICT', name)
    }
    byName.set(name, runnable)
  }

  const $runTask = async (name: string): Promise<TaskReport> => {
    const runnable = byName.get(name)
    if (!runnable) {
      throw new CompositionError('TASK_UNKNOWN', name)
    }
    try {
      await runnable.run()
      return { outcome: 'done' }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { message, outcome: 'failed' }
    }
  }

  const $schedule = async (scheduler: Scheduler): Promise<void> => {
    await Promise.all(
      [...byName.values()].map(({ run, task }) =>
        scheduler.schedule(task, async () => {
          await run()
        }),
      ),
    )
  }

  const $tasks = Object.freeze([...byName.values()].map(({ task }) => Object.freeze(task)))

  return { $runTask, $schedule, $tasks }
}
