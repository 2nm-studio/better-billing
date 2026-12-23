/**
 * Le tour : en écrivant sur la ligne du plugin, une transaction fait attendre la
 * suivante, qui lit alors des valeurs à jour.
 */
import { DatabaseError } from './errors.js'
import type { Store, StoreWriter } from './port.js'
import { createOnce, onceEach } from './rows.js'

export const TURNS = 'billing_turns'

export interface Turns {
  /** La ligne du plugin, avant d'ouvrir la transaction. */
  readonly prepare: (plugin: string) => Promise<void>
  /** En tout premier dans la transaction, avant toute lecture. */
  readonly take: (tx: StoreWriter, plugin: string) => Promise<void>
}

export const turnsOf = (store: Store): Turns => ({
  prepare: onceEach(async (name) => {
    await createOnce(store, TURNS, { name }, () => ({ name, value: 0 }))
  }),
  take: async (tx, name) => {
    // La ligne écrite reste retenue jusqu'à la validation.
    if ((await tx.increment(TURNS, { name }, 'value', 1)) === null) {
      throw new DatabaseError('TURN_MISSING', `${TURNS} has no row named ${name}`)
    }
  },
})
