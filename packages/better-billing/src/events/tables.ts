/** Les tables du cœur : le tour, les événements, et où en est chaque plugin qui écoute. */
import { contract } from '../contract.js'
import type { SchemaOptions, Table } from '../database/table.js'
import { field } from '../database/table.js'
import { TURNS } from '../database/turns.js'
import { CompositionError } from '../errors.js'
import type { Plugin } from '../plugin.js'
import { definePlugin } from '../plugin.js'

const api = contract('billing', 1)

export const EVENTS = 'billing_events'
export const COUNTERS = 'billing_event_counters'
export const CURSORS = 'billing_event_cursors'
export const FAILURES = 'billing_event_failures'
/** Une seule ligne : tous les événements partagent la même suite de numéros. */
export const COUNTER = 'events'

const eventsTable = api.table(EVENTS, {
  authId: field.string().optional(),
  authType: field.string().optional(),
  causationId: field.string().optional(),
  data: field.string(),
  id: field.id(),
  position: field.integer({ unique: true }),
  source: field.string(),
  subject: field.string().optional(),
  time: field.string(),
  type: field.string({ index: true }),
})

const countersTable = api.table(COUNTERS, {
  id: field.id(),
  name: field.string({ unique: true }),
  value: field.integer(),
})

const turnsTable = api.table(TURNS, {
  id: field.id(),
  name: field.string({ unique: true }),
  value: field.integer(),
})

const cursorsTable = api.table(CURSORS, {
  consumer: field.string({ unique: true }),
  id: field.id(),
  lockedUntil: field.string(),
  position: field.integer(),
})

const failuresTable = api.table(
  FAILURES,
  {
    attempts: field.integer(),
    consumer: field.string(),
    error: field.string(),
    eventId: field.string(),
    id: field.id(),
    position: field.integer(),
    retryAt: field.string(),
    subject: field.string().optional(),
  },
  { indexes: [{ fields: ['consumer', 'eventId'], unique: true }] },
)

export const publishes = (plugin: Plugin): boolean =>
  plugin.contract.pieces.some((piece) => piece.kind === 'event')

/**
 * Les tables du cœur, présentées comme celles d'un plugin : elles se génèrent et
 * se renomment comme les autres. Aucun plugin ne les reçoit.
 */
export const coreTables = (plugins: readonly Plugin[], schema: SchemaOptions = {}): Plugin => {
  const publishing = plugins.some(publishes)
  const writing = publishing || plugins.some((plugin) => plugin.tables.length > 0)
  const ids = new Set(plugins.map((plugin) => plugin.contract.id))
  const listening = plugins.some((plugin) =>
    plugin.on.some((listener) => ids.has(listener.event.plugin)),
  )
  const tables: Table[] = [
    ...(writing ? [turnsTable] : []),
    ...(publishing ? [countersTable, eventsTable] : []),
    ...(listening ? [cursorsTable, failuresTable] : []),
  ]
  for (const [name, options] of Object.entries(schema)) {
    if (options.additionalFields !== undefined) {
      throw new CompositionError('RENAME_UNKNOWN', `${name} takes no additional field`)
    }
  }
  return definePlugin(api.define([]), { schema, tables })
}
