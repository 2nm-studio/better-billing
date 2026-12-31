import type { DatabaseAdapter, StandardSchema } from '../src/core/index.js'

// Schémas Standard Schema écrits à la main : le cœur n'impose aucune bibliothèque.
export const schema = <T>(is: (value: unknown) => value is T): StandardSchema<T, T> => ({
  '~standard': {
    version: 1,
    vendor: 'test',
    validate: (value) => (is(value) ? { value } : { issues: [{ message: 'invalid value' }] }),
    jsonSchema: { input: () => ({}), output: () => ({}) },
  },
})

export const text = schema((value): value is string => typeof value === 'string')
export const amount = schema((value): value is number => typeof value === 'number')

const unused = () => Promise.reject(new Error('this test does not touch the database'))

/** Pour composer des plugins qui publient, sans base. */
export const noDatabase: DatabaseAdapter = {
  connect: () => ({
    count: unused,
    find: unused,
    list: unused,
    orm: 'none',
    repositoryContext: () => ({}),
    transaction: unused,
  }),
}
