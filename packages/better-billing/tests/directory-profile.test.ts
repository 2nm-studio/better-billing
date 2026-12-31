/** La fiche commune des personnes et des organisations (BB-37). */
import { afterAll, describe, expect, it } from 'vitest'
import { dialable, normalized, ProfileInput } from '../src/plugins/directory/contract/profile.js'
import { directory } from '../src/plugins/directory/index.js'
import { invoicing } from '../src/plugins/invoicing/index.js'
import { settings, stay } from './invoicing/settings.js'
import { testBilling } from './kit/index.js'

const address = { city: 'Yaoundé', country: 'CM', line1: 'Rue des Manguiers' }
const rows: Record<string, Record<string, unknown>> = {
  'p-1': {
    address,
    emails: [{ address: 'awa@exemple.cm' }, { address: 'awa@travail.cm', label: 'Travail' }],
    firstName: 'Awa',
    lastName: 'Ndiaye',
    passwordHash: 'secret',
    phones: [{ countryCode: '+237', label: 'Mobile', number: '690000000' }],
  },
  'p-2': { address: { line1: 'Sans ville' }, firstName: 'Paul' },
}
const contacts = () =>
  directory({
    organization: {
      get: () => Promise.resolve({ legalForm: 'SARL', name: 'Akwa' }),
    },
    patient: { get: (id) => Promise.resolve(rows[id] ?? null), kind: 'user' },
  })

const closers: (() => Promise<void>)[] = []
afterAll(async () => {
  await Promise.all(closers.map((close) => close()))
})

const start = async (required?: NonNullable<Parameters<typeof invoicing>[0]>['required']) => {
  const kit = await testBilling({
    plugins: [contacts(), invoicing({ ...settings, ...(required && { required }) })],
  })
  closers.push(kit.close)
  return kit.billing
}
const toPatient = (id: string, key: string) => ({
  ...stay,
  idempotencyKey: key,
  recipient: { ref: { id, type: 'patient' } },
})

describe('a profile', () => {
  it('gives a person a full name, several emails and a full address', async () => {
    const billing = await start()
    const awa = await billing.directory.get({ id: 'p-1', type: 'patient' })

    expect(awa).toMatchObject({ address, fullName: 'Awa Ndiaye', kind: 'user' })
    expect(awa?.emails).toHaveLength(2)
    expect(awa).not.toHaveProperty('passwordHash')
  })

  it('joins the name of an organization and its legal form', async () => {
    const billing = await start()

    await expect(billing.directory.get({ id: 'o', type: 'organization' })).resolves.toMatchObject({
      emails: [],
      fullName: 'Akwa SARL',
      kind: 'organization',
      phones: [],
    })
  })

  it('always computes the full name, with or without a legal form', () => {
    expect(normalized('organization', { name: 'Akwa' }).fullName).toBe('Akwa')
    expect(ProfileInput.parse({ fullName: 'Autre', name: 'Akwa' })).toEqual({ name: 'Akwa' })
  })

  it('takes a phone with no country code as absent', () => {
    const phones = [{ number: '690000000' }, { countryCode: '+237', extension: '12', number: '6' }]

    expect(normalized('user', { name: 'Awa', phones }).phones).toEqual([phones[1]])
  })

  it('dials the area code between the country code and the number', () => {
    const phone = { areaCode: '11', countryCode: '+55', number: '91234-5678' }

    expect(dialable(phone)).toBe('+5511912345678')
  })

  it('takes an address with no city or country as absent', async () => {
    const billing = await start()
    const paul = await billing.directory.get({ id: 'p-2', type: 'patient' })

    expect(paul).toMatchObject({ fullName: 'Paul' })
    expect(paul?.address).toBeUndefined()
  })
})

describe('what an invoice requires', () => {
  it('keeps a copy of the profile behind a reference', async () => {
    const billing = await start()
    const { invoiceId } = await billing.invoicing.issue(toPatient('p-1', 'a'))
    const invoice = await billing.invoicing.get({ invoiceId })

    expect(invoice.recipient.details).toMatchObject({ address, fullName: 'Awa Ndiaye' })
  })

  it('refuses an invoice when a required field is missing', async () => {
    const billing = await start({ user: ['address', 'address.postalCode', 'taxId'] })

    await expect(billing.invoicing.issue(toPatient('p-1', 'b'))).rejects.toMatchObject({
      code: 'RECIPIENT_DETAILS_INCOMPLETE',
      message: expect.stringContaining('address.postalCode, taxId'),
    })
  })

  it('still accepts a draft and a quote', async () => {
    const billing = await start({ user: ['taxId'] })
    const draft = await billing.invoicing.createDraft(toPatient('p-1', 'c'))

    await expect(billing.invoicing.issueQuote(toPatient('p-1', 'd'))).resolves.toBeDefined()
    await expect(
      billing.invoicing.issue({ idempotencyKey: 'e', invoiceId: draft.invoiceId }),
    ).rejects.toMatchObject({ code: 'RECIPIENT_DETAILS_INCOMPLETE' })
  })
})
