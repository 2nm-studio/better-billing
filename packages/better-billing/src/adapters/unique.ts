/** Reconnaître une valeur déjà prise, quels que soient l'ORM, la base et le pilote. */

/** PostgreSQL, Prisma, MySQL, SQL Server et SQLite. */
const CODES = new Set([
  '23505',
  'P2002',
  '1062',
  'ER_DUP_ENTRY',
  'ER_DUP_ENTRY_WITH_KEY_NAME',
  'ER_DUP_UNIQUE',
  '2601',
  '2627',
  '1555',
  '2067',
  '2579',
  'SQLITE_CONSTRAINT_PRIMARYKEY',
  'SQLITE_CONSTRAINT_ROWID',
  'SQLITE_CONSTRAINT_UNIQUE',
])

const TEXT = /unique(?: key)? constraint|duplicate (?:entry|key)/iu

/** `true` quand le code ou, faute de code, le texte le dit. */
const says = (error: object): boolean => {
  const code: unknown = Reflect.get(error, 'code')
  const numbers = [code, Reflect.get(error, 'errno'), Reflect.get(error, 'errcode')]
  if (numbers.some((value) => CODES.has(String(value)))) {
    return true
  }
  // SQLite n'a parfois qu'un code général : le texte précise la contrainte.
  const vague = code === undefined || code === null || code === 'SQLITE_CONSTRAINT'
  const message: unknown = Reflect.get(error, 'message')
  return vague && typeof message === 'string' && TEXT.test(message)
}

/** Suit `cause`, où les ORM gardent l'erreur du pilote. */
export const isUniqueViolation = (error: unknown): boolean => {
  const seen = new Set<object>()
  let current = error
  while (typeof current === 'object' && current !== null && !seen.has(current)) {
    seen.add(current)
    if (says(current)) {
      return true
    }
    current = Reflect.get(current, 'cause')
  }
  return false
}
