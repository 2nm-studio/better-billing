/** L'annuaire : les fiches que votre application donne, type par type. */
import { z } from 'zod'
import type { Reading, Ref, Row } from '../context.js'
import { keyOf, read } from '../context.js'

const entry = z.object({
  address: z
    .object({
      city: z.string().optional(),
      country: z.string().optional(),
      line1: z.string().optional(),
      line2: z.string().optional(),
      postalCode: z.string().optional(),
    })
    .nullish(),
  emails: z.array(z.object({ address: z.string(), label: z.string().optional() })).optional(),
  firstName: z.string().nullish(),
  id: z.string(),
  lastName: z.string().nullish(),
  name: z.string().nullish(),
  phones: z
    .array(
      z.object({
        areaCode: z.string().optional(),
        countryCode: z.string().optional(),
        label: z.string().optional(),
        number: z.string().optional(),
      }),
    )
    .optional(),
  taxId: z.string().nullish(),
  type: z.string(),
})
type Entry = z.output<typeof entry>

const types = z.array(
  z.object({
    kind: z.enum(['user', 'organization']),
    label: z.record(z.string(), z.string()).nullable(),
    type: z.string(),
  }),
)

const fullName = ({ firstName, id, lastName, name }: Entry): string =>
  name || [firstName, lastName].filter(Boolean).join(' ') || id

export interface Person {
  readonly name: string
  readonly ref: Ref
  readonly row: Row
}

const rowOf = (found: Entry, name: string, kind: string, label: string): Row => ({
  Client: name,
  Genre: kind === 'organization' ? 'Organisation' : 'Personne',
  Libellé: label,
  Identifiant: found.id,
  'E-mail': found.emails?.[0]?.address,
  'E-mails': (found.emails ?? []).map(({ address, label: of }) => ({
    Adresse: address,
    ...(of && { Libellé: of }),
  })),
  Téléphones: (found.phones ?? []).map(({ areaCode, countryCode, label: of, number }) => ({
    Indicatif: countryCode,
    Numéro: [areaCode, number].filter(Boolean).join(' '),
    ...(of && { Libellé: of }),
  })),
  'Identifiant fiscal': found.taxId ?? undefined,
  Adresse: found.address?.line1
    ? {
        'Ligne 1': found.address.line1,
        'Ligne 2': found.address.line2,
        'Code postal': found.address.postalCode,
        Ville: found.address.city,
        Pays: found.address.country,
      }
    : undefined,
  _: { ref: { id: found.id, type: found.type } },
})

/** L'annuaire se lit par curseur, jusqu'au bout. */
const everyEntry = async (
  reading: Pick<Reading, 'actions' | 'billing'>,
  type: string,
  cursor?: string,
): Promise<readonly z.output<typeof entry>[]> => {
  const page = await read(
    reading,
    'directory.search',
    { ...(cursor && { cursor }), limit: 100, type },
    z.object({ items: z.array(entry), nextCursor: z.string().nullable() }),
  )
  const items = page?.items ?? []
  return page?.nextCursor
    ? [...items, ...(await everyEntry(reading, type, page.nextCursor))]
    : items
}

/**
 * Les formulaires et les filtres désignent un client par son nom : deux homonymes
 * reçoivent une marque invisible, qui écrit leur identifiant. Rien ne change à l'écran.
 */
const marked = (name: string, id: string): string => {
  const bits = Array.from(id, (char) => (char.codePointAt(0) ?? 0).toString(2).padStart(8, '0'))
  const mark = Array.from(bits.join(''), (bit) => (bit === '1' ? '\u2063' : '\u2062'))
  return name + mark.join('')
}

export const directoryOf = async (
  reading: Pick<Reading, 'actions' | 'billing'>,
): Promise<readonly Person[]> => {
  const declared = (await read(reading, 'directory.types', {}, types)) ?? []
  const found = await Promise.all(
    declared.map(async ({ kind, label, type }) => {
      const items = await everyEntry(reading, type)
      return items.map((one) => ({ kind, label: label?.fr ?? type, one }))
    }),
  )
  const all = found.flat()
  const seen = new Map<string, number>()
  for (const { one } of all) {
    seen.set(fullName(one), (seen.get(fullName(one)) ?? 0) + 1)
  }
  return all.map(({ kind, label, one }) => {
    const plain = fullName(one)
    const name = seen.get(plain) === 1 ? plain : marked(plain, one.id)
    return { name, ref: { id: one.id, type: one.type }, row: rowOf(one, name, kind, label) }
  })
}

export const namesFrom = (people: readonly Person[]): Reading['nameOf'] => {
  const names = new Map(people.map(({ name, ref }) => [keyOf(ref), name]))
  return (ref) => names.get(keyOf(ref)) ?? ref.id
}
