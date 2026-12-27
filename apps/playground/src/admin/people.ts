/** Les personnes de la démonstration, comme votre base les donnerait. Toutes fictives. */
const PATIENTS = [
  ['p-42', 'Awa', 'Ndiaye'],
  ['p-43', 'Jean', 'Mbarga'],
  ['p-44', 'Fatou', 'Abena'],
  ['p-45', 'Serge', 'Kamga'],
  ['p-46', 'Grace', 'Etoundi'],
  ['p-47', 'Ibrahim', 'Bouba'],
] as const

export const PEOPLE = PATIENTS.map(([id, firstName, lastName]) => ({
  emails: [{ address: `${firstName.toLowerCase()}@example.com` }],
  firstName,
  id,
  lastName,
}))

const find = (wanted: string) => PEOPLE.find(({ id }) => id === wanted) ?? null

export const patient = {
  get: (id: string) => Promise.resolve(find(id)),
  kind: 'user' as const,
  label: { fr: 'Patient' },
  search: () => Promise.resolve({ items: PEOPLE }),
}

export const staff = {
  get: () => Promise.resolve({ emails: [], firstName: 'Sam', lastName: 'Fouda' }),
}
