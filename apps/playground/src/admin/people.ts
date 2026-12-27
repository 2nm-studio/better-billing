/** Les personnes et les organisations de la démonstration, comme votre base les donnerait. */
import { readJson } from '../server/store.js'

const PATIENTS = [
  ['p-42', 'Awa', 'Ndiaye'],
  ['p-43', 'Jean', 'Mbarga'],
  ['p-44', 'Fatou', 'Abena'],
  ['p-45', 'Serge', 'Kamga'],
  ['p-46', 'Grace', 'Etoundi'],
  ['p-47', 'Ibrahim', 'Bouba'],
] as const

export interface Person {
  readonly emails: { address: string }[]
  readonly firstName: string
  readonly id: string
  readonly lastName: string
}

export interface Organization {
  readonly emails: { address: string }[]
  readonly id: string
  readonly name: string
  readonly sector: string
}

export const PEOPLE: Person[] = PATIENTS.map(([id, firstName, lastName]) => ({
  emails: [{ address: `${firstName.toLowerCase()}@example.com` }],
  firstName,
  id,
  lastName,
}))

/** Les fiches de départ, puis celles que l'écran Annuaire a ajoutées. */
export const people = (): Person[] => [...PEOPLE, ...readJson<Person[]>('people.json', [])]
export const organizations = (): Organization[] =>
  readJson<Organization[]>('organizations.json', [])

// `directory` attend des lignes comme en rend une base ; une `interface` n'en est pas une.
const row = (item: { readonly id: string }) => ({
  ...Object.fromEntries(Object.entries(item)),
  id: item.id,
})
const found = (items: readonly { readonly id: string }[], wanted: string) => {
  const item = items.find(({ id }) => id === wanted)
  return Promise.resolve(item ? row(item) : null)
}

export const patient = {
  get: (id: string) => found(people(), id),
  kind: 'user' as const,
  label: { fr: 'Patient' },
  search: () => Promise.resolve({ items: people().map(row) }),
}

export const company = {
  get: (id: string) => found(organizations(), id),
  kind: 'organization' as const,
  label: { fr: 'Organisation' },
  search: () => Promise.resolve({ items: organizations().map(row) }),
}

export const staff = {
  get: () => Promise.resolve({ emails: [], firstName: 'Sam', lastName: 'Fouda' }),
}
