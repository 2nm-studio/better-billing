/** SHA-256, et un JSON dont l'ordre des clés ne dépend pas de la base. */
const sorted = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(sorted)
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .toSorted(([left], [right]) => (left < right ? -1 : 1))
        .map(([key, entry]) => [key, sorted(entry)]),
    )
  }
  return value
}

export const sha256 = async (bytes: Uint8Array): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export const hashOfContent = async (content: unknown): Promise<string> =>
  await sha256(new TextEncoder().encode(JSON.stringify(sorted(content))))
