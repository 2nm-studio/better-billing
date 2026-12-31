/**
 * Le traitement : chaque plugin lit les événements à la suite, retient où il en
 * est, et met de côté ce qui plante.
 */
import type { CloudEvent } from '../cloud-event.js'
import type { EventDefinition } from '../contract.js'
import type { Listening } from '../database/access.js'
import { DatabaseError } from '../database/errors.js'
import type { Store, StoredRow, StoreWriter } from '../database/port.js'
import { createOnce, onceEach } from '../database/rows.js'
import { CompositionError } from '../errors.js'
import { validate } from '../validation.js'
import type { Clock } from './publish.js'
import { COUNTER, COUNTERS, CURSORS, EVENTS, FAILURES } from './tables.js'

/** Au-delà, les suivants attendent l'appel ou la tâche suivante. */
const BUDGET = 100
/** Le temps pendant lequel un serveur garde un plugin pour lui. */
const LEASE = 30_000
/** 10 s, puis 1, 5, 10, 15, 20, 30 et 45 min, puis toutes les 30 min. */
const DEFAULT_DELAYS = [10, 60, 300, 600, 900, 1200, 1800, 2700, 1800]
/** Les échecs examinés à chaque pas. */
const FAILURES_READ = 1000

export interface Reaction {
  readonly event: EventDefinition
  readonly run: (event: CloudEvent, listening: Listening) => Promise<void>
}

export interface Consumer {
  readonly id: string
  /** Par type enregistré : `shop.sale.confirmed.v1`. */
  readonly reactions: ReadonlyMap<string, Reaction>
}

export interface ProcessFailure {
  readonly consumer: string
  readonly eventId: string
  readonly message: string
}

export interface ProcessReport {
  readonly failed: readonly ProcessFailure[]
  readonly processed: number
}

export interface Processor {
  /** Les curseurs, avant la première publication : ils partent de maintenant. */
  readonly prepare: () => Promise<void>
  readonly run: () => Promise<ProcessReport>
}

/** Ce qui marque un événement comme passé, et ce qui note son échec. */
interface Outcome {
  readonly done: (tx: StoreWriter) => Promise<void>
  readonly failed: (message: string) => Promise<void>
}

interface Report {
  readonly failed: ProcessFailure[]
  processed: number
}

interface Lease {
  readonly consumer: Consumer
  left: number
  until: string
}

const moved = (consumer: string): DatabaseError =>
  new DatabaseError('CURSOR_MOVED', `${consumer}: another server took over`)

const byPosition = (left: StoredRow, right: StoredRow): number =>
  Number(left.position) - Number(right.position)

const subjectOf = (row: StoredRow): string | undefined =>
  typeof row.subject === 'string' ? row.subject : undefined

const cloudEvent = (row: StoredRow, data: unknown): CloudEvent => {
  const subject = subjectOf(row)
  return {
    data,
    datacontenttype: 'application/json',
    id: String(row.id),
    source: String(row.source),
    specversion: '1.0',
    time: String(row.time),
    type: String(row.type),
    ...(subject === undefined ? {} : { subject }),
    ...(typeof row.causationId === 'string' ? { causationid: row.causationId } : {}),
    ...(typeof row.authId === 'string' ? { authid: row.authId } : {}),
    ...(typeof row.authType === 'string' ? { authtype: row.authType } : {}),
  }
}

/** Lance l'écouteur et range son issue. */
const attempt = async (
  store: Store,
  report: Report,
  consumer: string,
  reaction: Reaction,
  row: StoredRow,
  { done, failed }: Outcome,
): Promise<void> => {
  const eventId = String(row.id)
  const listening: Listening = { causationId: eventId, complete: done, completed: false }
  try {
    const name = `${reaction.event.plugin}.${reaction.event.name}`
    const stored: unknown = JSON.parse(String(row.data))
    const data = await validate(reaction.event.data, stored, 'EVENT_INVALID', name)
    await reaction.run(cloudEvent(row, data), listening)
    if (!listening.completed) {
      await store.transaction(done)
    }
    report.processed += 1
  } catch (error) {
    if (error instanceof DatabaseError && error.code === 'CURSOR_MOVED') {
      throw error
    }
    const message = error instanceof Error ? error.message : String(error)
    report.failed.push({ consumer, eventId, message })
    console.error(`better-billing: ${consumer} failed on ${String(row.type)} ${eventId}`, error)
    // Déjà passé : le rejouer doublerait ce que sa transaction a écrit.
    if (!listening.completed) {
      await failed(message)
    }
  }
}

/** Les attentes de l'application, ou celles par défaut ; refusées au démarrage si impossibles. */
export const retryDelaysOf = (delays: readonly number[] = DEFAULT_DELAYS): readonly number[] => {
  if (delays.length === 0 || !delays.every((delay) => Number.isFinite(delay) && delay > 0)) {
    throw new CompositionError(
      'RETRY_DELAYS_INVALID',
      'retryDelays takes at least one number of seconds above zero',
    )
  }
  return delays
}

export const processorOf = (
  store: Store,
  consumers: readonly Consumer[],
  ensureCounter: () => Promise<void>,
  delays: readonly number[],
  now: Clock,
): Processor => {
  const at = (delay = 0): string => new Date(now().getTime() + delay).toISOString()

  const retryAt = (attempts: number): string =>
    at(Number(delays[Math.min(attempts, delays.length) - 1]) * 1000)

  const lastPosition = async (): Promise<number> => {
    const counter = await store.find(COUNTERS, { name: COUNTER })
    return Number(counter?.value ?? 0)
  }

  const cursorOnce = onceEach(async (consumer) => {
    await createOnce(store, CURSORS, { consumer }, async () => ({
      consumer,
      lockedUntil: '',
      position: await lastPosition(),
    }))
  })

  const prepare = async (): Promise<void> => {
    if (consumers.length > 0) {
      await ensureCounter()
      await Promise.all(consumers.map(async ({ id }) => await cursorOnce(id)))
    }
  }

  const relock = async (consumer: string, from: string, to: string): Promise<boolean> => {
    const held = await store.transaction(
      async (tx) =>
        await tx.updateMany(CURSORS, { consumer, lockedUntil: from }, { lockedUntil: to }),
    )
    return held === 1
  }

  const claim = async (consumer: Consumer, left: number): Promise<Lease | undefined> => {
    const cursor = await store.find(CURSORS, { consumer: consumer.id })
    const held = String(cursor?.lockedUntil ?? '')
    if (!cursor || held > at()) {
      return
    }
    const until = at(LEASE)
    return (await relock(consumer.id, held, until)) ? { consumer, left, until } : undefined
  }

  const failuresOf = async (where: Record<string, string>): Promise<readonly StoredRow[]> => {
    const rows = await store.list(FAILURES, where, FAILURES_READ)
    return [...rows].sort(byPosition)
  }

  /** Le plus ancien échec à rejouer, sans doubler un plus ancien de son sujet. */
  const dueFailure = async (consumer: string): Promise<StoredRow | undefined> => {
    const present = at()
    const isDue = (failure: StoredRow | undefined): boolean =>
      failure !== undefined && String(failure.retryAt) <= present
    const seen = new Set<string | undefined>()
    const candidate = (await failuresOf({ consumer })).find((failure) => {
      const subject = subjectOf(failure)
      const first = subject === undefined || !seen.has(subject)
      seen.add(subject)
      return first && isDue(failure)
    })
    const subject = candidate && subjectOf(candidate)
    if (subject === undefined) {
      return candidate
    }
    // La liste est bornée : le sujet est relu pour être sûr de prendre son plus ancien.
    const [oldest] = await failuresOf({ consumer, subject })
    return isDue(oldest) ? oldest : undefined
  }

  const retry = async (
    { consumer }: Lease,
    report: Report,
    failure: StoredRow,
  ): Promise<boolean> => {
    const where = { consumer: consumer.id, position: Number(failure.position) }
    const done = async (tx: StoreWriter): Promise<void> => {
      if ((await tx.deleteMany(FAILURES, where)) !== 1) {
        throw moved(consumer.id)
      }
    }
    const row = await store.find(EVENTS, { position: where.position })
    const reaction = row ? consumer.reactions.get(String(row.type)) : undefined
    if (!(row && reaction)) {
      // Plus personne n'écoute ce type : il n'y a plus rien à rejouer.
      await store.transaction(done)
      return true
    }
    const attempts = Number(failure.attempts) + 1
    await attempt(store, report, consumer.id, reaction, row, {
      done,
      failed: async (message) => {
        await store.transaction(async (tx) => {
          await tx.updateMany(FAILURES, where, {
            attempts,
            error: message,
            retryAt: retryAt(attempts),
          })
        })
      },
    })
    return true
  }

  const nextEvent = async (position: number): Promise<StoredRow | null> =>
    await store.find(EVENTS, { position: position + 1 })

  /** L'événement qui suit le curseur ; `undefined` quand il n'y en a plus. */
  const forward = async ({ consumer }: Lease, report: Report): Promise<boolean | undefined> => {
    const cursor = await store.find(CURSORS, { consumer: consumer.id })
    const position = Number(cursor?.position)
    const row = await nextEvent(position)
    if (!row) {
      return
    }
    const done = async (tx: StoreWriter): Promise<void> => {
      const advanced = await tx.updateMany(
        CURSORS,
        { consumer: consumer.id, position },
        { position: position + 1 },
      )
      if (advanced !== 1) {
        throw moved(consumer.id)
      }
    }
    const subject = subjectOf(row)
    const park = async (attempts: number, next: string, error: string): Promise<void> => {
      await store.transaction(async (tx) => {
        await done(tx)
        await tx.create(FAILURES, {
          attempts,
          consumer: consumer.id,
          error,
          eventId: String(row.id),
          position: position + 1,
          retryAt: next,
          ...(subject === undefined ? {} : { subject }),
        })
      })
    }
    const reaction = consumer.reactions.get(String(row.type))
    if (!reaction) {
      await store.transaction(done)
      return true
    }
    // Derrière un échec de son sujet, il attend son tour sans être essayé.
    if (subject !== undefined && (await store.find(FAILURES, { consumer: consumer.id, subject }))) {
      await park(0, '', '')
      return true
    }
    await attempt(store, report, consumer.id, reaction, row, {
      done,
      failed: async (message) => {
        await park(1, retryAt(1), message)
      },
    })
    return true
  }

  /** Un pas après l'autre, tant qu'il reste à faire et que le plugin est à nous. */
  const walk = async (lease: Lease, report: Report): Promise<void> => {
    if (lease.left === 0) {
      return
    }
    const failure = await dueFailure(lease.consumer.id)
    const stepped = failure ? await retry(lease, report, failure) : await forward(lease, report)
    if (!stepped) {
      return
    }
    lease.left -= 1
    const until = at(LEASE)
    if (await relock(lease.consumer.id, lease.until, until)) {
      lease.until = until
      await walk(lease, report)
    }
  }

  /** Regardé sans rien réserver : un plugin retenu pour rien ferait attendre un autre. */
  const waiting = async (consumer: string): Promise<boolean> => {
    const cursor = await store.find(CURSORS, { consumer })
    return (
      (await nextEvent(Number(cursor?.position))) !== null ||
      (await dueFailure(consumer)) !== undefined
    )
  }

  /** Rend `true` s'il y a eu à faire : il faudra regarder de nouveau. */
  const drain = async (
    consumer: Consumer,
    budgets: Map<string, number>,
    report: Report,
  ): Promise<boolean> => {
    const left = budgets.get(consumer.id) ?? BUDGET
    const lease = left > 0 && (await waiting(consumer.id)) ? await claim(consumer, left) : undefined
    if (!lease) {
      return false
    }
    try {
      await walk(lease, report)
    } catch (error) {
      // Un autre serveur a repris le plugin : ce qui suit est à lui.
      if (!(error instanceof DatabaseError && error.code === 'CURSOR_MOVED')) {
        throw error
      }
    } finally {
      await relock(consumer.id, lease.until, '')
    }
    // Une prise sans rien à lire compte aussi : les tours s'arrêtent toujours.
    budgets.set(consumer.id, Math.min(lease.left, left - 1))
    return true
  }

  /** Recommence tant qu'un plugin avance : un écouteur a pu publier pour un autre. */
  const rounds = async (budgets: Map<string, number>, report: Report): Promise<void> => {
    const stepped = await Promise.all(
      consumers.map(async (consumer) => await drain(consumer, budgets, report)),
    )
    if (stepped.includes(true)) {
      await rounds(budgets, report)
    }
  }

  return {
    prepare,
    run: async () => {
      await prepare()
      const report: Report = { failed: [], processed: 0 }
      await rounds(new Map(), report)
      return report
    },
  }
}
