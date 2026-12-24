/** Le jeton du lien : tiré au hasard, gardé seulement sous son empreinte. */
const BYTES = 32

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')

export const newToken = (): string => hex(crypto.getRandomValues(new Uint8Array(BYTES)))

export const hashToken = async (token: string): Promise<string> =>
  hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))))
