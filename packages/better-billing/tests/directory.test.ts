/** L'annuaire des références, et les coordonnées qu'il donne à la facturation (BB-33). */
import { describe, expect, it, vi } from 'vitest'
import { createBilling } from '../src/core/index.js'
import { directory } from '../src/plugins/directory/index.js'

const awa = { id: 'awa', type: 'user' }
const rows = new Map([
  [
    'p_1',
    { name: 'Awa', passwordHash: 'secret', phones: [{ countryCode: '+237', number: '690000000' }] },
  ],
])
const patient = {
  get: (id: string) => Promise.resolve(rows.get(id) ?? null),
  kind: 'user' as const,
  label: { en: 'Patient', fr: 'Patient' },
  search: ({ limit }: { limit: number }) =>
    Promise.resolve({ items: [{ id: 'p_1', name: 'Awa' }].slice(0, limit) }),
}

const billing = createBilling({
  plugins: [directory({ patient })],
  authorize: ({ action }) => action === 'directory.read',
})

describe('the directory', () => {
  it('describes a reference, and nothing more than a profile', async () => {
    await expect(billing.directory.get({ id: 'p_1', type: 'patient' })).resolves.toEqual({
      emails: [],
      fullName: 'Awa',
      id: 'p_1',
      kind: 'user',
      name: 'Awa',
      phones: [{ countryCode: '+237', number: '690000000' }],
      type: 'patient',
    })
    await expect(billing.directory.get({ id: 'p_2', type: 'patient' })).resolves.toBeNull()
    await expect(billing.directory.get({ id: 'x', type: 'unknown' })).resolves.toBeNull()
  })

  it('reads several one by one when no getMany is given', async () => {
    const found = await billing.directory.getMany({ ids: ['p_1', 'p_2'], type: 'patient' })
    expect(found.map(({ id }) => id)).toEqual(['p_1'])
  })

  it('searches and lists its types', async () => {
    await expect(billing.directory.search({ type: 'patient' })).resolves.toEqual({
      items: [expect.objectContaining({ fullName: 'Awa', id: 'p_1', type: 'patient' })],
      nextCursor: null,
    })
    await expect(billing.directory.types({})).resolves.toEqual([
      { kind: 'user', label: { en: 'Patient', fr: 'Patient' }, type: 'patient' },
    ])
  })

  it('keeps search closed until a policy opens it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await expect(billing.$as(awa).directory.search({ type: 'patient' })).rejects.toThrow(
      'ACCESS_DENIED',
    )
    vi.restoreAllMocks()
  })

  it('refuses a type of its own without a kind', () => {
    expect(() => directory({ patient: { get: patient.get } })).toThrow(
      expect.objectContaining({ code: 'DIRECTORY_INVALID' }),
    )
  })
})
