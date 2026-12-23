/** Reconnaître une valeur déjà prise, dans la forme d'erreur de chaque pilote. */
import { describe, expect, it } from 'vitest'
import { isUniqueViolation } from '../src/adapters/unique.js'

const failure = (details: Record<string, unknown>, message = 'failed') =>
  Object.assign(new Error(message), details)

describe('a taken value', () => {
  it.each([
    ['PostgreSQL', failure({ code: '23505' })],
    ['PostgreSQL behind an ORM', failure({ cause: failure({ code: '23505' }) })],
    ['Prisma', failure({ code: 'P2002' })],
    ['MySQL', failure({ code: 'ER_DUP_ENTRY', errno: 1062 })],
    ['SQLite', failure({ code: 'SQLITE_CONSTRAINT_UNIQUE' })],
    ['SQLite in Node', failure({ code: 'ERR_SQLITE_ERROR', errcode: 2067 })],
    [
      'SQLite without a detailed code',
      failure({ code: 'SQLITE_CONSTRAINT' }, 'UNIQUE constraint failed: t.a'),
    ],
    ['a driver without a code', failure({}, 'Duplicate entry for key')],
  ])('is recognised from %s', (_from, error) => {
    expect(isUniqueViolation(error)).toBe(true)
  })

  it.each([
    ['a broken link', failure({ code: '23503' })],
    ['another error whose text mentions it', failure({ code: '42000' }, 'unique constraint')],
    ['a text', 'duplicate entry'],
    ['nothing', null],
  ])('is not seen in %s', (_from, error) => {
    expect(isUniqueViolation(error)).toBe(false)
  })

  it('stops on an error that is its own cause', () => {
    const error = failure({})
    Object.assign(error, { cause: error })

    expect(isUniqueViolation(error)).toBe(false)
  })
})
