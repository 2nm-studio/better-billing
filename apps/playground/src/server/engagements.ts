// Durées, échéances et changement programmé, sur un plan vendu à l'année.
import { billing } from './billing.js'
import type { Done, Input } from './factures.js'
import { plans } from './studio.js'

const month = { count: 1, unit: 'month' as const }
const companyOf = (id: string) => ({ id, type: 'company' })
const money = (amount: number) => `${amount.toLocaleString('fr')} XAF`

const yearly = async (name: string, price: number) =>
  await billing.subscriptions.createPlan({
    durations: [
      { count: 1 },
      { count: 12, discount: { amountMinor: price * 2, type: 'fixed' }, installments: [1, 12] },
    ],
    every: month,
    name,
    price: { amountMinor: price, currency: 'XAF' },
    products: [{ includes: {}, key: 'studio' }],
    visibility: 'public',
  })

let created: Promise<{ full: string; light: string }> | undefined
const offers = () => {
  created ??= (async () => {
    // Le produit « studio » est déclaré avec les autres plans.
    await plans()
    return {
      full: (await yearly('Studio Annuel', 10_000)).planVersionId,
      light: (await yearly('Studio Léger', 5000)).planVersionId,
    }
  })()
  return created
}

const current = async (customer: string) =>
  (await billing.subscriptions.list({ limit: 1, subscriber: companyOf(customer) })).rows[0]

const pay = async (customer: string) => {
  const due = (await current(customer))?.duePeriod
  if (!due) {
    return 'Rien à payer.'
  }
  const { attemptId } = await billing.payments.manual.declare({
    ...due.amount,
    payer: companyOf(customer),
    reference: `guichet-${due.id}`,
    target: { id: due.id, type: 'subscription-period' },
  })
  await billing.payments.manual.confirm({ attemptId })
  await billing.$processEvents()
  return `${money(due.amount.amountMinor)} payés.`
}

const open = async (customer: string) => {
  const subscription = await current(customer)
  if (subscription?.duePeriod) {
    return await pay(customer)
  }
  const period = await billing.subscriptions.renew({ subscriptionId: subscription?.id ?? '' })
  return `${await pay(customer)} ${period.installment ? `Échéance ${period.installment.index} sur ${period.installment.of}.` : ''}`
}

export const commitmentActions: Record<string, (input: Input) => Promise<Done>> = {
  cheaperLater: async ({ customer = '' }) => {
    await billing.subscriptions.scheduleChange({
      planVersionId: (await offers()).light,
      subscriptionId: (await current(customer))?.id ?? '',
    })
    return { message: 'Studio Léger est programmé : il prendra la suite de l’année en cours.' }
  },
  payInstallment: async ({ customer = '' }) => ({ message: await open(customer) }),
  subscribeYear: async () => {
    const customer = `societe-${crypto.randomUUID().slice(0, 8)}`
    const period = await billing.subscriptions.subscribe({
      duration: 12,
      installments: 12,
      planVersionId: (await offers()).full,
      subscriber: companyOf(customer),
    })
    return {
      customer,
      message: `Un an à 100 000 XAF au lieu de 120 000, en 12 fois : ${money(period.period.amount.amountMinor)} à payer.`,
    }
  },
}

export const commitmentState = async (customer: string) => {
  const subscription = await current(customer)
  if (!subscription) {
    return null
  }
  return {
    commitment: subscription.commitment,
    due: subscription.duePeriod?.amount.amountMinor ?? null,
    paidUntil: subscription.paidUntil,
    scheduled: subscription.scheduled !== null,
    status: subscription.status,
  }
}
