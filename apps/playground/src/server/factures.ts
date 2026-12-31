// Les routes de *votre* application : ce que le navigateur n'a pas le droit de faire seul.
// Un vrai backend écrit les mêmes, derrière sa propre authentification.
import { advance, clock } from '../admin/clock.js'
import { confirmOnPhone } from '../invoicing/notchpay-demo.js'
import { billing, outbox } from './billing.js'

const DAY = 86_400_000

const patient = {
  details: { emails: [{ address: 'awa@example.com' }], name: 'Awa Ndiaye' },
  ref: { id: 'p-42', type: 'patient' },
}
const stay = {
  discount: { rateBp: 500 },
  lines: [
    {
      description: 'Chambre, nuit',
      discount: { rateBp: 1000 },
      quantity: 2,
      unitAmountMinor: 15_000,
    },
    { description: 'Analyses', quantity: 1, unitAmountMinor: 10_000 },
  ],
  recipient: patient,
}

// Le rappel part à 09:00 UTC, 3 jours avant : à 9 jours, une semaine le dépasse à toute heure.
const dueIn9Days = () => new Date(clock().getTime() + 9 * DAY).toISOString().slice(0, 10)
const money = (amount: number, currency: string) => `${amount.toLocaleString('fr')} ${currency}`
const key = () => crypto.randomUUID()

export interface Input {
  readonly amount?: number
  readonly amountMinor?: number
  readonly currency?: string
  readonly customer?: string
  readonly feature?: string
  readonly invoiceId?: string
  readonly key?: string
  readonly mode?: 'down' | 'refuses' | 'up'
  readonly number?: string
  /** Le payeur peut verser une partie seulement. */
  readonly partial?: boolean
  readonly person?: string
  readonly quoteId?: string
  readonly recipient?: string
  readonly sector?: string
  readonly sessionId?: string
  readonly settlementId?: string
}

const note = async (kind: 'credit-note' | 'debit-note', invoiceId: string) => {
  const credit = kind === 'credit-note'
  const issue = credit ? billing.invoicing.issueCreditNote : billing.invoicing.issueDebitNote
  const made = await issue({
    idempotencyKey: key(),
    invoiceId,
    lines: [
      credit
        ? { description: 'Geste', quantity: 1, unitAmountMinor: 10_000 }
        : { description: 'Supplément', quantity: 1, unitAmountMinor: 5000 },
    ],
    reason: credit ? 'Geste commercial' : 'Prestation ajoutée',
  })
  return {
    message: `${credit ? 'Avoir' : 'Note de débit'} ${made.number} : ${money(made.totalMinor, made.currency)}.`,
    note: { id: made.adjustmentId, number: made.number, type: kind },
  }
}

export interface Done {
  readonly customer?: string
  readonly invoiceId?: string
  readonly key?: string
  readonly message: string
  readonly note?: { id: string; number: string; type: 'credit-note' | 'debit-note' }
  readonly quoteId?: string
  readonly sessionId?: string
  readonly url?: string
}

const paymentLink = async (invoiceId: string, partial = true): Promise<Done> => {
  const { sessionId, url } = await billing.checkout.createHostedSession({
    ...(partial && { partial: { minimumMinor: 10_000, mode: 'free' as const } }),
    target: { id: invoiceId, type: 'invoice' },
  })
  return { message: 'Lien de paiement prêt.', sessionId, url }
}

export const actions: Record<string, (input: Input) => Promise<Done>> = {
  advance: async () => {
    const { paymentId } = await billing.payments.manual.record({
      amountMinor: 20_000,
      currency: 'XAF',
      payer: patient.ref,
      target: { id: key(), type: 'advance' },
    })
    const receipt = await billing.invoicing.recordAdvance({
      amountMinor: 20_000,
      currency: 'XAF',
      idempotencyKey: key(),
      paymentId,
      recipient: patient.ref,
    })
    return { message: `Acompte ${receipt.number} reçu : il paiera la prochaine facture émise.` }
  },
  convert: async ({ quoteId = '', number }) => {
    const invoice = await billing.invoicing.convertQuote({ idempotencyKey: key(), quoteId })
    return { invoiceId: invoice.invoiceId, message: `${number} devient ${invoice.number}.` }
  },
  creditNote: ({ invoiceId = '' }) => note('credit-note', invoiceId),
  debitNote: ({ invoiceId = '' }) => note('debit-note', invoiceId),
  issue: async () => {
    const invoice = await billing.invoicing.issue({
      ...stay,
      dueOn: dueIn9Days(),
      idempotencyKey: key(),
    })
    return {
      invoiceId: invoice.invoiceId,
      message: `${invoice.number} émise : ${money(invoice.totalMinor, invoice.currency)}, dont TVA ${money(invoice.taxMinor, invoice.currency)}.`,
    }
  },
  cancelLink: async ({ sessionId = '' }) => {
    await billing.checkout.cancelSession({ sessionId })
    return { message: 'Lien annulé : rouvrez-le pour voir ce qu’Awa voit.' }
  },
  link: ({ invoiceId = '', partial }) => paymentLink(invoiceId, partial),
  phone: async () => {
    confirmOnPhone()
    await billing.$runTask('payments.verify')
    return { message: 'Awa a validé sur son téléphone ; le paiement est vérifié.' }
  },
  quote: async () => {
    const quote = await billing.invoicing.issueQuote({ ...stay, idempotencyKey: key() })
    return {
      message: `${quote.number} proposé : ${money(quote.totalMinor, quote.currency)}.`,
      quoteId: quote.quoteId,
    }
  },
  refund: async ({ amountMinor = 0, currency = 'XAF', invoiceId, settlementId = '' }) => {
    const refund = await billing.invoicing.recordRefund({
      amountMinor,
      currency,
      idempotencyKey: key(),
      method: 'cash',
      reason: invoiceId ? 'Trop-perçu' : 'Acompte non utilisé',
      source: invoiceId ? { invoiceId } : { settlementId },
    })
    return { message: `Pièce de caisse ${refund.number} : ${money(amountMinor, currency)} rendus.` }
  },
  void: async ({ invoiceId = '', number }) => {
    await billing.invoicing.void({ invoiceId, releaseMoney: true })
    return { message: `${number} annulée : l’argent reçu est de nouveau disponible.` }
  },
  week: async () => {
    advance(7)
    await billing.$runTask('workflows.advance')
    return { message: 'Une semaine plus tard : les rappels dus sont partis.' }
  },
}

/** Ce que l'écran lit et qui n'est pas une fonction de Billing. */
export const state = () => ({ now: clock().toISOString(), sent: outbox() })

export { paymentLink }
