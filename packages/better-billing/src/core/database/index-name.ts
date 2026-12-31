/** Les noms d'index, aux conventions de Laravel, et ceux trop longs des clés étrangères. */
const MAX_LENGTH = 63
const FNV_OFFSET = 2_166_136_261
const FNV_PRIME = 16_777_619

/** Une empreinte courte et stable : deux noms raccourcis ne se confondent pas. */
const fingerprint = (value: string): string => {
  let hash = FNV_OFFSET
  for (const character of value) {
    // biome-ignore lint/suspicious/noBitwiseOperators: FNV-1a
    hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), FNV_PRIME)
  }
  // biome-ignore lint/suspicious/noBitwiseOperators: entier non signé
  return (hash >>> 0).toString(16).padStart(8, '0')
}

const named = (stem: string, suffix: string): string => {
  if (stem.length + suffix.length <= MAX_LENGTH) {
    return `${stem}${suffix}`
  }
  const end = `_${fingerprint(stem)}${suffix}`
  return `${stem.slice(0, MAX_LENGTH - end.length)}${end}`
}

/** `<table>_<colonnes>_unique` ou `_index`, raccourci au-delà de ce qu'une base accepte. */
export const indexName = (table: string, columns: readonly string[], unique: boolean): string =>
  named(`${table}_${columns.join('_')}`, unique ? '_unique' : '_index')

/**
 * Le nom d'une clé étrangère que Drizzle rendrait trop long : MySQL le refuse,
 * PostgreSQL le coupe sans le dire. Rien quand le nom de Drizzle tient.
 */
export const longForeignKeyName = (
  from: { readonly column: string; readonly table: string },
  to: { readonly column: string; readonly table: string },
): string | undefined => {
  const stem = `${from.table}_${from.column}_${to.table}_${to.column}`
  return stem.length + '_fk'.length <= MAX_LENGTH ? undefined : named(stem, '_fk')
}
