import { CompositionError, createBilling } from '@2nm-studio/better-billing'
import { digest, notes } from './plugins.js'

const composeAll = () => createBilling({ plugins: [digest(), notes()] })

const composeWithoutNotes = () =>
  // @ts-expect-error TypeScript refuse déjà cette liste : `digest` a besoin de `notes`.
  createBilling({ plugins: [digest()] })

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
