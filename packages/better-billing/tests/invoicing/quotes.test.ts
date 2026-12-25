import { afterEach, describe, expect, it } from 'vitest'
import { invoicing } from '../../src/plugins/invoicing/index.js'
import { testBilling, testClock } from '../kit/index.js'
import { awa, contacts, settings, stay } from './settings.js'

const open: { close: () => Promise<void> }[] = []
afterEach(async () => {
  await Promise.all(open.splice(0).map(async (kit) => await kit.close()))
})

const bench = async () => {
  let rate = 1925
  const clock = testClock('2027-01-15T08:00:00.000Z')
  const kit = await testBilling({
    clock,
    plugins: [
      contacts(),
      invoicing({ ...settings, taxes: () => ({ vat: { label: 'TVA', rateBp: rate } }) }),
    ],
  })
  open.push(kit)
  const raise = () => {
    rate = 2500
  }
  return { billing: kit.billing.invoicing, clock, kit, raise }
}

const offer = { ...stay, idempotencyKey: 'q', validUntil: '2027-01-31' }
const refusal = (code: string) => expect.objectContaining({ code })

describe('a quote', () => {
  it('has its own number and the amounts of the page', async () => {
    const { billing, kit } = await bench()

    const quote = await billing.issueQuote(offer)

    expect(quote).toMatchObject({
      number: 'DEV-0001',
      status: 'open',
      totalMinor: 41_917,
      validUntil: '2027-01-31',
    })
    await expect(billing.getQuote({ quoteId: quote.quoteId })).resolves.toEqual(quote)
    await expect(kit.events()).resolves.toMatchObject([{ type: 'billing.quote.issued.v1' }])
  })

  it('becomes one invoice, at the prices and rates of the quote', async () => {
    const { billing, kit, raise } = await bench()
    const { quoteId } = await billing.issueQuote(offer)
    raise()

    const invoice = await billing.convertQuote({ idempotencyKey: 'c', quoteId })

    expect(invoice).toMatchObject({
      number: 'FAC-20270115-0001',
      status: 'open',
      totalMinor: 41_917,
    })
    await expect(billing.getQuote({ quoteId })).resolves.toMatchObject({
      invoiceId: invoice.invoiceId,
      status: 'converted',
    })
    await expect(billing.convertQuote({ idempotencyKey: 'c', quoteId })).resolves.toEqual(invoice)
    await expect(billing.convertQuote({ idempotencyKey: 'd', quoteId })).rejects.toThrow(
      refusal('QUOTE_NOT_OPEN'),
    )
    const types = (await kit.events()).map((event) => event.type)
    expect(types).toContain('billing.quote.converted.v1')
  })

  it('expires the day after its last one', async () => {
    const { billing, clock } = await bench()
    const { quoteId } = await billing.issueQuote(offer)

    clock.set('2027-02-01T08:00:00.000Z')

    await expect(billing.convertQuote({ idempotencyKey: 'c', quoteId })).rejects.toThrow(
      refusal('QUOTE_EXPIRED'),
    )
  })

  it('can be rewritten and discarded as a draft, cancelled once issued', async () => {
    const { billing } = await bench()
    const draft = await billing.createQuoteDraft(offer)
    const { quoteId } = draft
    expect(draft).toMatchObject({ number: null, status: 'draft' })

    await expect(
      billing.updateQuoteDraft({ ...stay, quoteId, validUntil: '2027-03-01' }),
    ).resolves.toMatchObject({ validUntil: '2027-03-01' })
    await expect(billing.cancelQuote({ quoteId })).rejects.toThrow(refusal('QUOTE_NOT_OPEN'))
    await billing.issueQuote({ idempotencyKey: 'i', quoteId })
    await expect(billing.discardQuote({ quoteId })).rejects.toThrow(refusal('QUOTE_NOT_DRAFT'))
    await expect(billing.cancelQuote({ quoteId })).resolves.toMatchObject({ status: 'cancelled' })
    await expect(billing.listQuotes({ limit: 10, recipient: awa })).resolves.toHaveLength(1)
  })
})
