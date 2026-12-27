/** Les lignes d'une base : des interfaces, des colonnes en plus, des `null`. */
import { describe, expect, it } from 'vitest'
import { createBilling } from '../src/core/index.js'
import type { DirectorySource } from '../src/plugins/directory/index.js'
import { directory } from '../src/plugins/directory/index.js'

interface Member {
  readonly email: null | string
  readonly emails: readonly { readonly address: null | string }[]
  readonly firstName: string
  readonly lastName: null | string
  readonly phones: null
  readonly taxId: null
}

const awa: Member = {
  email: null,
  emails: [{ address: null }, { address: 'awa@example.com' }],
  firstName: 'Awa',
  lastName: null,
  phones: null,
  taxId: null,
}

const user: DirectorySource = { get: (): Promise<Member> => Promise.resolve(awa) }

// @ts-expect-error un prénom n'est pas un nombre
const wrong: DirectorySource = { get: () => Promise.resolve({ firstName: 1 }) }

describe('a database row in the directory', () => {
  it('reads null as an empty text', async () => {
    const billing = createBilling({ plugins: [directory({ user })] })
    await expect(billing.directory.get({ id: 'awa', type: 'user' })).resolves.toEqual({
      emails: [{ address: 'awa@example.com' }],
      firstName: 'Awa',
      fullName: 'Awa',
      id: 'awa',
      kind: 'user',
      lastName: '',
      phones: [],
      taxId: '',
      type: 'user',
    })
    expect(wrong).toBeDefined()
  })
})
