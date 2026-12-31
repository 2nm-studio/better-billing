import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { STYLES } from '../src/plugins/checkout-portal/react/styles.js'

const read = (file: string) =>
  readFileSync(new URL(`../src/plugins/checkout-portal/react/${file}`, import.meta.url), 'utf8')

/** La règle de la marque d'un écran d'état, sous le nom de la pastille. */
const WIDE_BADGE = /\.bb-badge\{[^}]*width:4\.5rem/u

describe('the styles of the payment page', () => {
  it('keeps the badge of an option apart from the mark of a status screen', () => {
    expect(read('options.tsx')).toContain('className="bb-badge"')
    expect(read('status.tsx')).not.toContain('bb-badge')
    expect(STYLES).not.toMatch(WIDE_BADGE)
    // La marque d'un écran d'état a son propre nom : ni la pastille, ni le logo d'une option.
    expect(read('status.tsx')).toContain('className="bb-seal"')
    expect(read('options.tsx')).not.toContain('bb-seal')
  })
})
