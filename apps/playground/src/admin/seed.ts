/** Des données fictives qui remplissent chaque écran, écrites par les fonctions publiques. */
import type { billing as Billing } from './billing.js'
import { PEOPLE } from './people.js'

const DAY = 86_400_000
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10)

const CARE = [
  ['Consultation générale', 1, 10_000],
  ['Chambre, nuit', 2, 15_000],
  ['Analyse sanguine', 1, 12_500],
  ['Radiographie', 1, 18_000],
  ['Kinésithérapie, séance', 4, 7500],
  ['Vaccination', 3, 6000],
  ['Échographie', 1, 22_000],
] as const

const lineOf = (index: number) => {
  const [description, quantity, unitAmountMinor] = CARE[index % CARE.length] ?? CARE[0]
  return { description, quantity, unitAmountMinor }
}

const partyOf = (index: number) => {
  const person = PEOPLE[index % PEOPLE.length] ?? PEOPLE[0]
  const id = person?.id ?? 'p-42'
  return {
    details: {
      emails: person?.emails ?? [],
      name: `${person?.firstName} ${person?.lastName}`,
    },
    ref: { id, type: 'patient' },
  }
}

/** L'un après l'autre : les numéros de pièce suivent l'ordre. */
const inTurn = async (count: number, work: (index: number) => Promise<void>): Promise<void> => {
  const step = async (index: number): Promise<void> => {
    if (index < count) {
      await work(index)
      await step(index + 1)
    }
  }
  await step(0)
}

const invoices = async (billing: typeof Billing) => {
  await inTurn(12, async (index) => {
    const issued = await billing.invoicing.issue({
      dueOn: inDays(index * 3 - 6),
      idempotencyKey: `invoice-${index}`,
      lines: [lineOf(index), lineOf(index + 3)],
      recipient: partyOf(index),
    })
    // Un tiers payé en entier, un tiers en partie, un tiers à payer.
    if (index % 3 === 2) {
      return
    }
    const { attemptId } = await billing.payments.manual.declare({
      amountMinor: index % 3 === 0 ? issued.totalMinor : 5000,
      currency: 'XAF',
      payer: partyOf(index).ref,
      reference: `VIR-2026-${100 + index}`,
      target: { id: issued.invoiceId, type: 'invoice' },
    })
    // Les trois derniers restent à vérifier par l'équipe.
    if (index < 7) {
      await billing.payments.manual.confirm({ attemptId })
    }
  })
}

const quotes = async (billing: typeof Billing) => {
  await inTurn(4, async (index) => {
    const draft = await billing.invoicing.createQuoteDraft({
      idempotencyKey: `quote-${index}`,
      lines: [lineOf(index + 1)],
      recipient: partyOf(index + 2),
      validUntil: inDays(30),
    })
    if (index < 3) {
      await billing.invoicing.issueQuote({
        idempotencyKey: `quote-issue-${index}`,
        quoteId: draft.quoteId,
      })
    }
  })
}

const offers = async (billing: typeof Billing) => {
  await billing.catalog.createProduct({ key: 'suivi', kind: 'service', name: 'Suivi santé' })
  await billing.catalog.addFeature({
    key: 'consultations',
    name: { fr: 'Consultations par mois' },
    productKey: 'suivi',
    type: 'capacity',
  })
  await billing.catalog.publishProduct({ key: 'suivi' })
  await billing.catalog.createProduct({ key: 'bilan', kind: 'service', name: 'Bilan annuel' })
  const plan = await billing.subscriptions.createPlan({
    every: { count: 1, unit: 'month' },
    name: 'Suivi mensuel',
    price: { amountMinor: 20_000, currency: 'XAF' },
    products: [{ includes: { consultations: { value: 4 } }, key: 'suivi' }],
    visibility: 'public',
  })
  await inTurn(3, async (index) => {
    await billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      subscriber: partyOf(index).ref,
    })
  })
  await billing.entitlements.grant({
    beneficiary: partyOf(3).ref,
    customer: partyOf(3).ref,
    key: 'welcome',
    product: 'suivi',
    value: 2,
    feature: 'consultations',
  })
}

export const seed = async (billing: typeof Billing): Promise<void> => {
  // Avant tout : la destination reçoit les paiements qui suivent. Son nom ne mène nulle part.
  await billing.webhooks.createDestination({
    events: ['billing.payment.succeeded'],
    url: 'https://compta.clinique.invalid/hooks',
  })
  await invoices(billing)
  await quotes(billing)
  await offers(billing)
}
