import { describe, expect, it } from 'vitest'
import { Invoice } from '../../src/plugins/invoicing/internal/domain/invoice.js'
import { analyses, chambre } from './fixtures.js'

const content = {
  currency: 'XAF',
  discount: { rateBp: 500 },
  lines: [chambre, analyses],
}
const at = '2027-01-10T08:00:00.000Z'

const issued = () => {
  const invoice = Invoice.draft(content)
  invoice.issue({ at, number: 'FAC-0001' })
  return invoice
}

const refusal = (code: string) => expect.objectContaining({ code })

describe('an invoice', () => {
  it('is a draft without a number, and can be rewritten', () => {
    const invoice = Invoice.draft(content)

    invoice.revise({ currency: 'XAF', lines: [analyses] })

    expect(invoice.state).toMatchObject({ status: 'draft', totalMinor: 11_925 })
    expect(invoice.state.number).toBeUndefined()
  })

  it('is issued once, with a number and a date', () => {
    const invoice = issued()

    expect(invoice.state).toMatchObject({
      dueMinor: 41_917,
      issuedAt: at,
      number: 'FAC-0001',
      status: 'open',
    })
    expect(invoice.pullFacts()).toEqual(['issued'])
    expect(() => invoice.issue({ at, number: 'FAC-0002' })).toThrow(refusal('INVOICE_NOT_DRAFT'))
    expect(() => invoice.revise(content)).toThrow(refusal('INVOICE_NOT_DRAFT'))
    expect(() => invoice.discard()).toThrow(refusal('INVOICE_NOT_DRAFT'))
  })

  it('cannot be issued empty', () => {
    const invoice = Invoice.draft({ currency: 'XAF', lines: [] })

    expect(() => invoice.issue({ at, number: 'FAC-0001' })).toThrow(refusal('INVOICE_EMPTY'))
  })

  it('is settled at once when there is nothing to pay', () => {
    const invoice = Invoice.draft({ ...content, discount: { rateBp: 10_000 } })

    invoice.issue({ at, number: 'FAC-0001' })

    expect(invoice.state.status).toBe('settled')
    expect(invoice.pullFacts()).toEqual(['issued', 'settled'])
  })

  it('can be discarded as a draft only', () => {
    const invoice = Invoice.draft(content)

    invoice.discard()

    expect(invoice.state.status).toBe('discarded')
    expect(() => invoice.issue({ at, number: 'FAC-0001' })).toThrow(refusal('INVOICE_NOT_DRAFT'))
  })

  it('takes money line after line, and keeps the rest', () => {
    const invoice = issued()

    expect(invoice.receive(20_000)).toBe(20_000)

    expect(invoice.state).toMatchObject({ dueMinor: 21_917, paidMinor: 20_000, status: 'open' })
    expect(invoice.state.lines.map((line) => line.dueMinor)).toEqual([10_588, 11_329])
    expect(invoice.receive(50_000)).toBe(21_917)
    expect(invoice.state).toMatchObject({ dueMinor: 0, status: 'settled' })
    expect(invoice.receive(1)).toBe(0)
  })

  it('takes no money before it is issued', () => {
    expect(Invoice.draft(content).receive(100)).toBe(0)
  })

  it('can be voided only while no money came in', () => {
    const paid = issued()
    paid.receive(1)
    const untouched = issued()

    untouched.void()

    expect(untouched.state.status).toBe('void')
    expect(untouched.receive(100)).toBe(0)
    expect(() => paid.void()).toThrow(refusal('INVOICE_HAS_SETTLEMENT'))
    expect(() => Invoice.draft(content).void()).toThrow(refusal('INVOICE_NOT_ISSUED'))
  })

  it('is replaced by another one, under the same conditions', () => {
    const invoice = issued()

    invoice.replaceBy('next')

    expect(invoice.state).toMatchObject({ replacedById: 'next', status: 'replaced' })
  })

  it('is lowered by a credit note and raised by a debit note', () => {
    const invoice = issued()
    invoice.receive(41_917)

    invoice.credit(5000)
    expect(invoice.state).toMatchObject({
      creditedMinor: 5000,
      overpaidMinor: 5000,
      status: 'settled',
    })
    invoice.debit(8000)
    expect(invoice.state).toMatchObject({ dueMinor: 3000, overpaidMinor: 0, status: 'open' })
    expect(() => invoice.credit(45_000)).toThrow(refusal('CREDIT_TOO_LARGE'))
    expect(() => invoice.void()).toThrow(refusal('INVOICE_HAS_SETTLEMENT'))
  })

  it('cannot be voided once it has a correction', () => {
    const invoice = issued()
    invoice.debit(1)

    expect(() => invoice.void()).toThrow(refusal('INVOICE_HAS_ADJUSTMENT'))
  })

  it('is the same once restored from its state', () => {
    const invoice = issued()

    expect(Invoice.restore(invoice.state).state).toEqual(invoice.state)
  })
})
