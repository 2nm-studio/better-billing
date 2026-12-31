/** Ce que reçoit un gabarit pour l'émetteur et le destinataire (BB-37). */
import { describe, expect, it } from 'vitest'
import { signatory } from '../src/plugins/invoicing/internal/documents/data.js'

const ref = { id: 'p-1', type: 'patient' }
const details = {
  address: { city: 'Yaoundé', country: 'CM', line1: 'Rue 1', postalCode: '100' },
  emails: [{ address: 'awa@exemple.cm' }],
  fullName: 'Awa Ndiaye',
  kind: 'user',
  phones: [{ countryCode: '+237', extension: '12', label: 'Mobile', number: '6 90 00 00 00' }],
}

describe('a party of a document', () => {
  it('lays out what is known, and nothing for what is not', () => {
    const party = signatory({ details, ref }, { locale: 'fr-FR' })

    expect(party.lines).toEqual([
      'Rue 1',
      '100 Yaoundé',
      'Cameroun',
      'Mobile : +237 6 90 00 00 00, poste 12',
      'awa@exemple.cm',
    ])
    expect(party).toMatchObject({ kind: 'user', legal: 'Awa Ndiaye', name: 'Awa Ndiaye' })
    expect(party.missing).toEqual([])
  })

  it('says which required fields are missing', () => {
    const party = signatory(
      { details: null, ref },
      { locale: 'fr-FR', required: { organization: ['taxId'] } },
    )

    expect(party).toMatchObject({ lines: [], name: 'patient p-1' })
    expect(party.missing).toEqual(['taxId'])
  })
})
