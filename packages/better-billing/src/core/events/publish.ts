/**
 * La publication : l'événement attend la fin de la transaction, puis reçoit son
 * numéro et s'écrit avec les données.
 */

import { isUniqueViolation } from '../../adapters/unique.js'
import type { Ref } from '../access.js'
import type { EventDefinition } from '../contract.js'
import { DatabaseError } from '../database/errors.js'
import type { Store, StoreWriter } from '../database/port.js'
import type { Plugin } from '../plugin.js'
import type { InferInput, StandardSchema } from '../schema.js'
import { ValidationError, validate } from '../validation.js'
import { COUNTER, COUNTERS, EVENTS } from './tables.js'

export interface PublishOptions {
  /** Ce que le fait concerne : `payment/pay-123`. */
  readonly subject?: string | undefined
}

export type Publish = <Data extends StandardSchema<unknown, unknown>>(
  event: EventDefinition<string, number, string, Data>,
  data: InferInput<Data>,
  options?: PublishOptions,
) => Promise<void>

interface Recorded {
  readonly authId?: string
  readonly authType?: string
  readonly causationId?: string
  readonly data: string
  readonly source: string
  readonly subject?: string
  readonly time: string
  readonly type: string
}

/** JSON écrit autre chose, ou rien, pour tout le reste. */
const isJson = (value: unknown): boolean => {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return true
  }
  if (typeof value === 'number') {
    return Number.isFinite(value)
  }
  if (Array.isArray(value)) {
    return value.every(isJson)
  }
  if (typeof value !== 'object') {
    return false
  }
  const prototype: unknown = Object.getPrototypeOf(value)
  return (
    (prototype === Object.prototype || prototype === null) &&
    Object.values(value).every((entry) => entry === undefined || isJson(entry))
  )
}

const record = async (
  event: EventDefinition,
  data: unknown,
  subject: string | undefined,
  time: string,
): Promise<Recorded> => {
  const name = `${event.plugin}.${event.name}`
  const value = await validate(event.data, data, 'EVENT_INVALID', name)
  if (!isJson(value)) {
    throw new ValidationError('EVENT_INVALID', name, [{ message: 'data is not plain JSON' }])
  }
  return {
    data: JSON.stringify(value),
    source: `/better-billing/${event.plugin}`,
    time,
    type: `${event.type}.v${event.eventVersion}`,
    ...(subject === undefined ? {} : { subject }),
  }
}

/** La ligne du compteur doit exister avant qu'une transaction ne la demande. */
export const counterFor = (store: Store): (() => Promise<void>) => {
  let ready = false
  return async () => {
    if (ready) {
      return
    }
    if (!(await store.find(COUNTERS, { name: COUNTER }))) {
      try {
        await store.transaction(async (tx) => {
          await tx.create(COUNTERS, { name: COUNTER, value: 0 })
        })
      } catch (error) {
        // Un autre serveur l'a créée entre-temps.
        if (!isUniqueViolation(error)) {
          throw error
        }
      }
    }
    ready = true
  }
}

/** Une écriture après l'autre : la transaction n'a qu'une connexion. */
const append = async (
  tx: StoreWriter,
  [event, ...rest]: readonly Recorded[],
  position: number,
): Promise<void> => {
  if (event) {
    await tx.create(EVENTS, { ...event, position })
    await append(tx, rest, position + 1)
  }
}

/**
 * Prend les numéros en tout dernier : la ligne du compteur reste verrouillée
 * jusqu'à la validation, donc personne n'en reçoit un plus grand avant.
 */
const write = async (tx: StoreWriter, events: readonly Recorded[]): Promise<void> => {
  const last = await tx.increment(COUNTERS, { name: COUNTER }, 'value', events.length)
  if (last === null) {
    throw new DatabaseError('COUNTER_MISSING', `${COUNTERS} has no row named ${COUNTER}`)
  }
  await append(tx, events, last - events.length + 1)
}

const ignore = (): void => undefined

/** D'où vient une publication : au nom de qui, ou quel événement la provoque. */
export interface Cause {
  readonly author?: Ref | undefined
  readonly causationId?: string | undefined
}

/** L'instant présent. */
export type Clock = () => Date

const causeOf = ({ author, causationId }: Cause) => ({
  ...(author ? { authId: author.id, authType: author.type } : {}),
  ...(causationId === undefined ? {} : { causationId }),
})

/** Les publications d'une transaction de ce plugin. */
export const outboxOf = ({ contract }: Plugin, now: Clock, cause: Cause = {}) => {
  const origin = causeOf(cause)
  const queued: Promise<Recorded>[] = []
  let closed = false

  const publish: Publish = (event, data, options) => {
    const name = `${event.plugin}.${event.name}`
    if (closed) {
      return Promise.reject(new DatabaseError('TRANSACTION_CLOSED', `publish ${name}`))
    }
    const recorded = contract.pieces.includes(event)
      ? record(event, data, options?.subject, now().toISOString())
      : Promise.reject(new DatabaseError('EVENT_NOT_OWNED', `${contract.id} publishes ${name}`))
    const entry = recorded.then((value) => ({ ...value, ...origin }))
    queued.push(entry)
    const answer = recorded.then(() => undefined)
    // Un refus non attendu par le plugin ne fait pas tomber le processus : la
    // transaction échoue à sa fin, avec la même erreur. La file n'est pas lue
    // quand elle échoue plus tôt, elle a donc aussi son écouteur.
    entry.catch(ignore)
    answer.catch(ignore)
    return answer
  }

  return {
    /** Ce que la transaction va annoncer. */
    announced: async (): Promise<readonly Recorded[]> => await Promise.all(queued),
    close: () => {
      closed = true
    },
    /** Rend le nombre d'événements écrits. */
    flush: async (tx: StoreWriter): Promise<number> => {
      if (queued.length > 0) {
        await write(tx, await Promise.all(queued))
      }
      return queued.length
    },
    publish,
  }
}
