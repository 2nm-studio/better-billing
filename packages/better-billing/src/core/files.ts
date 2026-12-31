/**
 * Les fichiers publics. Appeler `staticFile` déclare ; le cœur sert sous
 * `basePath/public/`. Aucun système de fichiers : le contenu arrive en base64.
 */
import { CompositionError } from './errors.js'

const TYPES: Readonly<Record<string, string>> = {
  css: 'text/css',
  js: 'text/javascript',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  webp: 'image/webp',
}
const NAME = /^(?<stem>[\w-]+)\.(?<extension>[a-z]+)$/u
const SCHEME = 'billing-file:'

export const PUBLIC_DIRECTORY = 'public'

interface Stored {
  readonly base64: string
  readonly type: string
}

const files = new Map<string, Stored>()

/** FNV-1a : une version du contenu dans l'adresse, pas une signature. */
const versionOf = (content: string): string => {
  let hash = 0x81_1c_9d_c5
  for (let index = 0; index < content.length; index += 1) {
    // biome-ignore lint/suspicious/noBitwiseOperators: c'est le calcul de FNV-1a
    hash = Math.imul(hash ^ content.charCodeAt(index), 0x01_00_01_93) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/** Une référence à donner à un plugin ; il en fait une adresse. */
export const staticFile = (filename: string, base64: string): string => {
  const { stem, extension = '' } = NAME.exec(filename)?.groups ?? {}
  const type = TYPES[extension]
  if (!(stem && type)) {
    throw new CompositionError('PUBLIC_FILE_INVALID', `${filename}: unknown public file type`)
  }
  const name = `${stem}.${versionOf(base64)}.${extension}`
  files.set(name, { base64, type })
  return `${SCHEME}${name}`
}

export const refuseDataUri = (value: string | undefined, where: string): void => {
  if (value?.startsWith('data:')) {
    throw new CompositionError('PUBLIC_FILE_INVALID', `${where}: declare the image with staticFile`)
  }
}

/** Le contenu d'une référence, pour qui l'incorpore : un document PDF. */
export const dataUriOf = (value: string): string | undefined => {
  const found = value.startsWith(SCHEME) ? files.get(value.slice(SCHEME.length)) : undefined
  return found && `data:${found.type};base64,${found.base64}`
}

/** L'adresse d'une référence ; toute autre valeur passe telle quelle. */
export const addressOfFile = (
  value: string,
  { basePath, publicUrl }: { readonly basePath: string; readonly publicUrl: string | null },
): string =>
  value.startsWith(SCHEME)
    ? `${publicUrl ?? ''}${basePath}/${PUBLIC_DIRECTORY}/${value.slice(SCHEME.length)}`
    : value

/** Pour l'auteur d'un plugin : une image reçue, ou le fichier qu'il sert. */
export const publicFiles = Object.freeze({
  addressOf: (reference: string, basePath: string): string =>
    addressOfFile(reference, { basePath, publicUrl: null }),
  dataUriOf,
  refuseDataUri,
})

export const publicPathsUnder = (basePath: string): readonly string[] =>
  [...files.keys()].map((name) => `${basePath}/${PUBLIC_DIRECTORY}/${name}`)

export const servedFile = (name: string): Response | undefined => {
  const found = files.get(name)
  if (!found) {
    return
  }
  const bytes = Uint8Array.from(atob(found.base64), (character) => character.charCodeAt(0))
  return new Response(bytes, {
    headers: {
      'cache-control': 'public, max-age=31536000, immutable',
      // Un SVG ouvert seul ne doit rien exécuter.
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'content-type': found.type,
      'x-content-type-options': 'nosniff',
    },
  })
}
