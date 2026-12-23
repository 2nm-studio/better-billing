import type { StandardSchema } from '../src/index.js'

// Schémas Standard Schema écrits à la main : le cœur n'impose aucune bibliothèque.
export const schema = <T>(is: (value: unknown) => value is T): StandardSchema<T, T> => ({
  '~standard': {
    version: 1,
    vendor: 'test',
    validate: (value) => (is(value) ? { value } : { issues: [{ message: 'invalid value' }] }),
  },
})

export const text = schema((value): value is string => typeof value === 'string')
export const amount = schema((value): value is number => typeof value === 'number')
