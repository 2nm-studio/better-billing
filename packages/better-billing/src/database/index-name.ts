/** Les noms d'index, aux conventions de Laravel. */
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

/** `<table>_<colonnes>_unique` ou `_index`, raccourci au-delà de ce qu'une base accepte. */
export const indexName = (table: string, columns: readonly string[], unique: boolean): string => {
  const suffix = unique ? '_unique' : '_index'
  const stem = `${table}_${columns.join('_')}`
  if (stem.length + suffix.length <= MAX_LENGTH) {
    return `${stem}${suffix}`
  }
  const end = `_${fingerprint(stem)}${suffix}`
  return `${stem.slice(0, MAX_LENGTH - end.length)}${end}`
}
