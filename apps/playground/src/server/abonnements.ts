// Les routes de votre application pour les abonnements et les droits.
import { advance } from '../admin/clock.js'
import { billing } from './billing.js'
import type { Done, Input } from './factures.js'
import { FEATURES, plans } from './studio.js'

const PEOPLE = ['awa', 'bruno']

const companyOf = (id: string) => ({ id, type: 'company' })
const userOf = (id: string) => ({ id, type: 'user' })
const money = (amount: number, currency: string) => `${amount.toLocaleString('fr')} ${currency}`

/** Au guichet : déclaré puis confirmé, et la période devient active. */
const payPeriod = async (
  customer: string,
  period: { id: string; amount: { amountMinor: number; currency: string } },
) => {
  const { attemptId } = await billing.payments.manual.declare({
    ...period.amount,
    payer: companyOf(customer),
    reference: `guichet-${period.id}`,
    target: { id: period.id, type: 'subscription-period' },
  })
  await billing.payments.manual.confirm({ attemptId })
  await billing.$processEvents()
  return money(period.amount.amountMinor, period.amount.currency)
}

const current = async (customer: string) => {
  const { rows } = await billing.subscriptions.list({
    limit: 1,
    subscriber: companyOf(customer),
  })
  return rows[0]
}

const later = async (days: number) => {
  advance(days)
  await billing.$processEvents()
  await billing.$runTask('workflows.advance')
  await billing.$runTask('subscriptions.endTerms')
  await billing.$processEvents()
}

export const subscriptionActions: Record<string, (input: Input) => Promise<Done>> = {
  addSeat: async ({ customer = '' }) => {
    const subscription = await current(customer)
    const period = await billing.subscriptions.addSeats({
      quantity: 1,
      subscriptionId: subscription?.id ?? '',
    })
    return {
      message: `Une place de plus, au prorata : ${money(period.amount.amountMinor, period.amount.currency)} à payer.`,
    }
  },
  consume: async ({ amount = 1, customer = '', feature = '', person = 'awa' }) => {
    await billing.entitlements.consume({
      amount,
      beneficiary: userOf(person),
      customer: companyOf(customer),
      feature,
      operationKey: crypto.randomUUID(),
      product: 'studio',
    })
    return { message: 'Accepté : le reste diminue.' }
  },
  later: async () => {
    await later(4)
    return { message: 'Quatre jours plus tard : rappels et échéances sont passés.' }
  },
  payDue: async ({ customer = '' }) => {
    const due = (await current(customer))?.duePeriod
    if (!due) {
      return { message: 'Rien à payer.' }
    }
    return { message: `${await payPeriod(customer, due)} payés au guichet.` }
  },
  renew: async ({ customer = '' }) => {
    const subscription = await current(customer)
    const period = await billing.subscriptions.renew({ subscriptionId: subscription?.id ?? '' })
    return {
      message: `${await payPeriod(customer, period)} payés : la suite commencera à l’échéance.`,
    }
  },
  seat: async ({ customer = '', person = 'awa' }) => {
    const [pool] = await billing.entitlements.listSeatPools({ customer: companyOf(customer) })
    if (!pool) {
      return { message: 'Les places arrivent avec la première période payée.' }
    }
    const held = pool.holders.some(({ beneficiary }) => beneficiary.id === person)
    const call = { beneficiary: userOf(person), poolId: pool.id }
    await (held ? billing.entitlements.releaseSeat(call) : billing.entitlements.assignSeat(call))
    return { message: held ? 'La place est libre.' : 'La place est donnée.' }
  },
  subscribeTeam: async () => {
    const customer = `entreprise-${crypto.randomUUID().slice(0, 8)}`
    const { period } = await billing.subscriptions.subscribe({
      planVersionId: (await plans()).team,
      quantity: 2,
      subscriber: companyOf(customer),
    })
    return {
      customer,
      message: `Souscrit : ${money(period.amount.amountMinor, period.amount.currency)} à payer.`,
    }
  },
  subscribeTrial: async () => {
    const customer = `cabinet-${crypto.randomUUID().slice(0, 8)}`
    await billing.subscriptions.subscribe({
      planVersionId: (await plans()).trial,
      subscriber: companyOf(customer),
    })
    await billing.$processEvents()
    return { customer, message: 'Essai de 14 jours commencé : rien à payer.' }
  },
}

/** Ce que l'écran montre d'un client : son abonnement, ses places, les droits de chacun. */
export const subscriptionState = async (customer: string) => {
  const subscription = await current(customer)
  if (!subscription) {
    return null
  }
  const [pools, ...rights] = await Promise.all([
    billing.entitlements.listSeatPools({ customer: companyOf(customer) }),
    ...PEOPLE.map((person) =>
      billing.entitlements.list({ beneficiary: userOf(person), customer: companyOf(customer) }),
    ),
  ])
  const trial = (await plans()).trial === subscription.planVersionId
  return {
    due: subscription.duePeriod?.amount,
    features: FEATURES.map(({ key, label }) => ({
      key,
      label,
      people: rights.map(({ rows }) => {
        const right = rows.find(({ feature }) => feature === key)
        if (!right || (!right.allowed && right.limit === null)) {
          return 'non'
        }
        return right.limit === null ? 'oui' : `${right.remaining} / ${right.limit}`
      }),
    })),
    holders: pools[0]?.holders.map(({ beneficiary }) => beneficiary.id) ?? [],
    paidUntil: subscription.paidUntil,
    plan: trial ? 'Studio Solo (essai)' : undefined,
    quantity: subscription.quantity,
    size: pools[0]?.size ?? 0,
    status: subscription.status,
  }
}
