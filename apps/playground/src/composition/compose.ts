import type { Authorize } from '@2nm-studio/better-billing'
import { CompositionError, createBilling } from '@2nm-studio/better-billing'
import { database } from './database.js'
import { bills, digest, notes } from './plugins.js'

/** La règle de l'application : Claire fait tout, un client lit ses factures. */
const authorize: Authorize = ({ action, caller, concerned }) =>
  caller.id === 'claire' ||
  (action === 'bills.read' &&
    concerned.some(({ as, ref }) => as === 'recipient' && ref.id === caller.id))

const composeAll = () =>
  createBilling({ authorize, database, plugins: [digest(), notes(), bills()] })

const composeWithoutNotes = () =>
  // @ts-expect-error TypeScript refuse déjà cette liste : `digest` a besoin de `notes`.
  createBilling({ database, plugins: [digest()] })

export type Billing = ReturnType<typeof composeAll>

export type Composition =
  | { readonly billing: Billing; readonly refusal?: undefined }
  | { readonly billing?: undefined; readonly refusal: string }

export const compose = (withoutNotes: boolean): Composition => {
  try {
    if (withoutNotes) {
      composeWithoutNotes()
    }
    return { billing: composeAll() }
  } catch (error) {
    if (error instanceof CompositionError) {
      return { refusal: error.message }
    }
    throw error
  }
}
