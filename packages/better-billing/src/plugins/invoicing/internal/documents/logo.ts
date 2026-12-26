/** Le logo devient une image `data:` au moment de produire le fichier. */

import { dataUriOf } from '../../../../core/files.js'
import type { Ref } from '../../../../core/index.js'
import { BillingError } from '../../../../core/index.js'
import type { DocumentOptions } from './settings.js'

const invalid = (): BillingError =>
  new BillingError('LOGO_INVALID', 'the logo must be a PNG or JPEG image')

const dataUri = (bytes: Uint8Array): string => {
  const [first, second] = bytes
  let type: string | undefined
  if (first === 0x89 && second === 0x50) {
    type = 'image/png'
  } else if (first === 0xff && second === 0xd8) {
    type = 'image/jpeg'
  }
  if (!type) {
    throw invalid()
  }
  const binary = Array.from(bytes, (byte) => String.fromCodePoint(byte)).join('')
  return `data:${type};base64,${btoa(binary)}`
}

export const logoOf = async (
  { logo }: DocumentOptions,
  issuer: Ref,
): Promise<string | undefined> => {
  const given = typeof logo === 'function' ? await logo({ issuer }) : logo
  const found = typeof given === 'string' ? (dataUriOf(given) ?? given) : given
  if (found === undefined) {
    return
  }
  if (typeof found !== 'string') {
    return dataUri(found)
  }
  if (found.startsWith('data:image/png') || found.startsWith('data:image/jpeg')) {
    return found
  }
  if (!found.startsWith('https://')) {
    throw invalid()
  }
  const response = await fetch(found)
  if (!response.ok) {
    throw new BillingError('LOGO_UNAVAILABLE', `the logo answered ${response.status}`)
  }
  return dataUri(new Uint8Array(await response.arrayBuffer()))
}
