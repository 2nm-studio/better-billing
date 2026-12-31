// L'annuaire de *votre* application : Better Billing ne garde pas vos personnes.
import type { Organization, Person } from '../admin/people.js'
import { organizations, PEOPLE, people } from '../admin/people.js'
import { billing } from './billing.js'
import type { Done, Input } from './factures.js'
import { writeJson } from './store.js'

const FIRST = ['Aïcha', 'Boris', 'Carine', 'Didier', 'Estelle', 'Franck', 'Mireille', 'Paul']
const LAST = ['Atangana', 'Biya', 'Djoumessi', 'Essomba', 'Fotso', 'Nana', 'Onana', 'Tchoupo']
const SECTORS: Record<string, readonly string[]> = {
  association: ['Les Amis du Wouri', 'Solidarité Bassa', 'Mères de Nkolbisson'],
  clinique: ['Clinique des Flamboyants', 'Cabinet Bonanjo', 'Centre médical Mvog-Ada'],
  école: ['École Les Manguiers', 'Collège Saint-Luc', 'Institut Polytech Akwa'],
  entreprise: ['Sawa Logistique', 'Kribi Solaire', 'Atelier Numérique 237'],
  'salle de sport': ['Fit Deido', 'Studio Bonapriso', 'Olympe Bastos'],
}

const PEOPLE_IDS = new Set(PEOPLE.map(({ id }) => id))

const pick = (items: readonly string[]) => items[Math.floor(Math.random() * items.length)] ?? ''
const short = () => crypto.randomUUID().slice(0, 6)
const slug = (text: string) =>
  text
    .normalize('NFD')
    .replaceAll(/[^a-zA-Z0-9]+/gu, '.')
    .toLowerCase()

export const directoryActions: Record<string, (input: Input) => Promise<Done>> = {
  addOrganizations: ({ sector = 'entreprise' }) => {
    const name = `${pick(SECTORS[sector] ?? [sector])} ${short().slice(0, 3).toUpperCase()}`
    const made: Organization = {
      emails: [{ address: `contact@${slug(name)}.example` }],
      id: `org-${short()}`,
      name,
      sector,
    }
    writeJson('organizations.json', [...organizations(), made])
    return Promise.resolve({ message: `${name} ajoutée à l’annuaire.` })
  },
  addPeople: () => {
    const made: Person[] = Array.from({ length: 3 }, () => {
      const firstName = pick(FIRST)
      const lastName = pick(LAST)
      const id = `p-${short()}`
      return {
        emails: [{ address: `${slug(firstName)}.${id}@example.com` }],
        firstName,
        id,
        lastName,
      }
    })
    writeJson('people.json', [...people().filter(({ id }) => !PEOPLE_IDS.has(id)), ...made])
    return Promise.resolve({ message: '3 personnes ajoutées à l’annuaire.' })
  },
  billTo: async ({ recipient = '' }) => {
    const organization = organizations().find(({ id }) => id === recipient)
    const invoice = await billing.invoicing.issue({
      idempotencyKey: crypto.randomUUID(),
      lines: [{ description: 'Prestation', quantity: 1, unitAmountMinor: 25_000 }],
      recipient: { ref: { id: recipient, type: organization ? 'company' : 'patient' } },
    })
    return {
      invoiceId: invoice.invoiceId,
      message: `${invoice.number} émise : son nom et son e-mail viennent de l’annuaire.`,
    }
  },
}

export const directoryState = () => ({ organizations: organizations(), people: people() })
