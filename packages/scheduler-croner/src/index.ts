/** Tient l'horloge des tâches planifiées avec croner, dans un serveur allumé. */
import type { ScheduledTask, Scheduler } from '@2nm-studio/better-billing/core'
import { Cron } from 'croner'

export interface CronerScheduler extends Scheduler {
  /** Arrête toutes les horloges, à l'extinction du serveur. */
  readonly stop: () => void
}

export interface CronerOptions {
  /** Reçoit l'échec d'une passe ; la tâche repassera à son heure. */
  readonly onError?: ((error: unknown, task: ScheduledTask) => void) | undefined
}

const report = (error: unknown, task: ScheduledTask): void => {
  console.error(`better-billing: task ${task.name} failed`, error)
}

export const cronerScheduler = ({ onError = report }: CronerOptions = {}): CronerScheduler => {
  const jobs: Cron[] = []

  return {
    schedule: (task, run) => {
      jobs.push(
        new Cron(
          task.cron,
          {
            catch: (error) => onError(error, task),
            // Une passe encore en cours fait sauter la suivante, dans ce processus.
            protect: true,
            timezone: task.timeZone,
          },
          run,
        ),
      )
    },
    stop: () => {
      for (const job of jobs.splice(0)) {
        job.stop()
      }
    },
  }
}
