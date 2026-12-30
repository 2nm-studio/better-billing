/** Les gestes sur les plans, les abonnements, les liens et les droits. */
import { z } from 'zod'
import type { Gesture } from './actions.js'
import { minor } from './context.js'
import { need, numberOf, rowId, text } from './values.js'

const UNITS: Readonly<Record<string, string>> = {
  Année: 'year',
  Jour: 'day',
  Mois: 'month',
  Semaine: 'week',
}
const ALLOCATIONS: Readonly<Record<string, string>> = {
  'Par client': 'per-customer',
  'Par place': 'per-seat',
  'Places mises en commun': 'per-seat-pooled',
}

const FREE = 'Plan gratuit : '

type Values = Readonly<Record<string, unknown>>

const includedOf = (value: unknown): boolean | number | string => {
  if (value === true || value === 'true' || value === 'Activé') {
    return true
  }
  if (value === false || value === 'false') {
    return false
  }
  const counted = Number(value)
  return Number.isNaN(counted) || value === '' ? String(value) : counted
}

const featureOf = (line: Values, currency: string) => {
  const allocation = ALLOCATIONS[text(line.Partage) ?? '']
  const reset = UNITS[text(line['Remise à zéro']) ?? '']
  const beyond = numberOf(line.Dépassement)
  return {
    value: includedOf(line.Valeur),
    ...(allocation && { allocation }),
    ...(reset && { reset }),
    ...(beyond !== undefined && { beyond: { amountMinor: minor(beyond, currency), currency } }),
  }
}

/** Les lignes à plat de l'éditeur redeviennent des produits et leurs features. */
export const productsOf = (lines: readonly Values[], currency: string) => {
  const products = new Map<string, Record<string, unknown>>()
  for (const line of lines) {
    const key = need(line.Clé ?? line.Produit, 'Produit')
    const includes = products.get(key) ?? {}
    const feature = text(line.Fonctionnalité)
    if (feature) {
      includes[feature] = featureOf(line, currency)
    }
    products.set(key, includes)
  }
  return [...products].map(([key, includes]) => ({ includes, key }))
}

const trialOf = (given: unknown) => {
  if (typeof given !== 'object' || given === null) {
    return
  }
  const trial = given as Values
  const lasting = (trial.Durée ?? {}) as Values
  const overrides: Record<string, Record<string, unknown>> = {}
  for (const change of (trial.Différences ?? []) as readonly Values[]) {
    const product = overrides[String(change.Clé)] ?? {}
    product[String(change.Fonctionnalité)] = {
      value: change.Mode === 'retirée' ? false : includedOf(change.Valeur),
    }
    overrides[String(change.Clé)] = product
  }
  return {
    atEnd: trial.Fin === 'Passe au payant' ? 'charge' : 'end',
    every: { count: numberOf(lasting.Nombre) ?? 14, unit: UNITS[String(lasting.Unité)] },
    overrides,
  }
}

const DISCOUNTS: Readonly<Record<string, string>> = { Montant: 'fixed', Pourcentage: 'percentage' }

const SEPARATORS = /[\s,;]+/u

/** « 1, 3, 12 » : les nombres d'échéances proposés. */
const installmentsOf = (given: unknown) =>
  text(given)?.split(SEPARATORS).filter(Boolean).map(Number)

/** Les lignes « Durée » du formulaire ; aucune : le contrat garde un seul rythme. */
const durationsOf = (given: unknown, currency: string) =>
  ((given ?? []) as readonly Values[]).map((line) => {
    const count = numberOf(line.Durée) ?? 1
    const split = installmentsOf(line.Échéances)
    const sold = split ? { count, installments: split } : { count }
    const type = DISCOUNTS[text(line['Type de remise']) ?? '']
    const value = numberOf(line['Valeur de remise']) ?? 0
    if (!type) {
      return sold
    }
    const discount =
      type === 'fixed' ? { amountMinor: minor(value, currency), type } : { percent: value, type }
    return { ...sold, discount }
  })

/** La durée et les échéances choisies en souscrivant ; absentes : le serveur décide. */
const chosen = (values: Values) => {
  const duration = numberOf(values.Durée)
  const installments = numberOf(values.Échéances)
  return {
    ...(duration !== undefined && { duration }),
    ...(installments !== undefined && { installments }),
  }
}

const termsOf = (values: Values, products: readonly Values[]) => {
  const currency = text(values.Devise) ?? 'XAF'
  const trial = trialOf(values.Essai)
  const durations = durationsOf(values.Durées, currency)
  return {
    ...(durations.length > 0 && { durations }),
    every: {
      count: numberOf(values.Fréquence) ?? 1,
      unit: UNITS[need(values.Rythme, 'Rythme')],
    },
    price: { amountMinor: minor(numberOf(values.Prix) ?? 0, currency), currency },
    products: productsOf(products, currency),
    ...(trial && { trial }),
  }
}

const onSubscription =
  (operation: string, quantity = false): Gesture =>
  async (acting, request) => {
    await acting.call(operation, {
      subscriptionId: rowId(request),
      ...(quantity && { quantity: numberOf(request.values.Quantité) ?? 1 }),
    })
    return { id: rowId(request), screen: 'abonnements' }
  }

const onSeat =
  (operation: string): Gesture =>
  async (acting, request) => {
    await acting.call(operation, {
      beneficiary: acting.refOf(need(request.values.Bénéficiaire, 'Bénéficiaire')),
      poolId: rowId(request),
    })
    return { id: rowId(request), screen: 'places' }
  }

const usage =
  (operation: string): Gesture =>
  async (acting, request) => {
    const { values } = request
    const customer = acting.refOf(need(values.Client, 'Client'))
    const beneficiary = text(values.Bénéficiaire)
    await acting.call(operation, {
      amount: numberOf(values.Quantité) ?? 1,
      // Sans personne choisie, le client agit pour lui-même.
      beneficiary: beneficiary ? acting.refOf(beneficiary) : customer,
      customer,
      feature: need(values.Fonctionnalité, 'Fonctionnalité'),
      operationKey: request.key,
      product: need(values.Produit, 'Produit'),
    })
    return { screen: 'consommations' }
  }

const beneficiaries =
  (operation: string, many: boolean): Gesture =>
  async (acting, { values }) => {
    const names = need(values[many ? 'Bénéficiaires' : 'Bénéficiaire'], 'Bénéficiaire')
    const refs = names.split(',').map((name) => acting.refOf(name.trim()))
    await acting.call(operation, {
      customer: acting.refOf(need(values.Client, 'Client')),
      ...(many ? { beneficiaries: refs } : { beneficiary: refs[0] }),
    })
    return {}
  }

const offerId = z.object({ id: z.string() })

export const COMMERCE: Readonly<Record<string, Gesture>> = {
  acceptOffer: async (acting, request) => {
    const quantity = numberOf(request.values.Quantité)
    await acting.call('subscriptions.acceptOffer', {
      offerId: rowId(request),
      ...chosen(request.values),
      ...(quantity !== undefined && { quantity }),
    })
    return { screen: 'abonnements' }
  },
  activatePeriod: async (acting, request) => {
    const reference = text(request.values.Référence)
    await acting.call('subscriptions.activatePeriod', {
      periodId: need(request.row.periodId, 'periodId'),
      ...(reference && { reference }),
    })
    return { id: rowId(request), screen: 'abonnements' }
  },
  addSeats: onSubscription('subscriptions.addSeats', true),
  archivePlan: async (acting, request) => {
    await acting.call('subscriptions.archivePlan', { planId: need(request.row.key, 'planId') })
    return { screen: 'plans' }
  },
  assignSeat: onSeat('entitlements.assignSeat'),
  cancel: async (acting, request) => {
    // « Règle du plan » n'envoie rien ; « Tout arrêter » écarte le plan de repli.
    const next = text(request.values.Suite) ?? ''
    const free = next.startsWith(FREE) ? acting.planIdOf(next.slice(FREE.length)) : undefined
    await acting.call('subscriptions.cancel', {
      subscriptionId: rowId(request),
      ...(free && { fallbackPlanId: free }),
      ...(next === 'Tout arrêter' && { fallbackPlanId: null }),
    })
    return { id: rowId(request), screen: 'abonnements' }
  },
  cancelSession: async (acting, request) => {
    await acting.call('checkout.cancelSession', { sessionId: rowId(request) })
    return { screen: 'liens' }
  },
  renewSession: async (acting, request) =>
    z
      .object({ url: z.string() })
      .parse(await acting.call('checkout.renewSession', { sessionId: rowId(request) })),
  changePlan: async (acting, request) => {
    const quantity = numberOf(request.values.Quantité)
    await acting.call('subscriptions.changePlan', {
      planVersionId: acting.planOf(need(request.values.Version, 'Version')),
      subscriptionId: rowId(request),
      ...chosen(request.values),
      ...(quantity !== undefined && { quantity }),
    })
    return { id: rowId(request), screen: 'abonnements' }
  },
  claimOverage: onSubscription('entitlements.claimOverage'),
  confirmUsage: async (acting, request) => {
    await acting.call('entitlements.confirm', {
      amount: numberOf(request.values.Quantité) ?? 1,
      operationKey: need(request.row.key, 'operationKey'),
    })
    return { screen: 'consommations' }
  },
  consume: usage('entitlements.consume'),
  createOffer: async (acting, request) => {
    const { values } = request
    const price = numberOf(values.Prix)
    const currency = text(values.Devise) ?? 'XAF'
    const rhythm = UNITS[text(values.Rythme) ?? '']
    const name = text(values.Nom)
    const made = offerId.parse(
      await acting.call('subscriptions.createOffer', {
        from: acting.planOf(need(values.Plan ?? values.Version, 'Plan')),
        subscriber: acting.refOf(need(values.Client, 'Client')),
        validUntil: need(values.Validité, 'Validité'),
        ...(name && { name }),
        ...(price !== undefined && { price: { amountMinor: minor(price, currency), currency } }),
        ...(values.Durées !== undefined && {
          durations: durationsOf(values.Durées, currency),
        }),
        ...(rhythm && { every: { count: numberOf(values.Fréquence) ?? 1, unit: rhythm } }),
        ...(request.products.length > 0 && {
          products: productsOf(request.products, currency),
        }),
      }),
    )
    return { id: made.id, screen: 'offres' }
  },
  createPlan: async (acting, request) => {
    const { values } = request
    const fallback = text(values['Plan de repli'])
    const perSeat = values['Par place'] === 'Oui'
    await acting.call('subscriptions.createPlan', {
      ...termsOf(values, request.products),
      ...(fallback && { fallbackPlanId: acting.planIdOf(fallback) }),
      name: need(values.Nom, 'Nom'),
      visibility: values.Visibilité === 'Privé' ? 'private' : 'public',
      ...(perSeat && {
        per: 'seat',
        seats: {
          assignment: values.Attribution === 'Automatique' ? 'automatic' : 'manual',
          reassignment: values.Réattribution === 'Fin de période' ? 'period-end' : 'free',
        },
      }),
    })
    return { screen: 'plans' }
  },
  publishPlanVersion: async (acting, request) => {
    await acting.call('subscriptions.publishPlanVersion', {
      ...termsOf(request.values, request.products),
      existingSubscribers:
        request.values['Abonnés actuels'] === 'Migrer au renouvellement'
          ? 'move-at-renewal'
          : 'keep',
      planId: need(request.row.key, 'planId'),
    })
    return { screen: 'plans' }
  },
  recordUsage: usage('entitlements.record'),
  release: async (acting, request) => {
    await acting.call('entitlements.release', {
      operationKey: need(request.row.key, 'operationKey'),
    })
    return { screen: 'consommations' }
  },
  releaseSeat: onSeat('entitlements.releaseSeat'),
  removeBeneficiaries: beneficiaries('entitlements.removeBeneficiaries', true),
  removeBeneficiary: beneficiaries('entitlements.removeBeneficiary', false),
  removeSeats: onSubscription('subscriptions.removeSeats', true),
  renew: onSubscription('subscriptions.renew'),
  reserve: usage('entitlements.reserve'),
  setBeneficiaries: beneficiaries('entitlements.setBeneficiaries', true),
  setBeneficiary: beneficiaries('entitlements.setBeneficiary', false),
  subscribe: async (acting, request) => {
    const { values } = request
    await acting.call('subscriptions.subscribe', {
      planVersionId: acting.planOf(need(values.Version ?? values.Plan, 'Version')),
      ...chosen(values),
      quantity: numberOf(values.Quantité) ?? 1,
      subscriber: acting.refOf(need(values.Client, 'Client')),
    })
    return { screen: 'abonnements' }
  },
  grant: async (acting, request) => {
    const { values } = request
    const beneficiary = text(values.Bénéficiaire)
    const feature = text(values.Fonctionnalité)
    const value = text(values.Valeur)
    const endsAt = text(values.Fin)
    await acting.call('entitlements.grant', {
      customer: acting.refOf(need(values.Client, 'Client')),
      key: request.key,
      product: need(values.Produit, 'Produit'),
      ...(beneficiary && { beneficiary: acting.refOf(beneficiary) }),
      ...(feature && { feature }),
      ...(value && { value: includedOf(value) }),
      ...(endsAt && { endsAt: new Date(endsAt).toISOString() }),
    })
    return { screen: 'droits' }
  },
  withdrawOffer: async (acting, request) => {
    await acting.call('subscriptions.withdrawOffer', { offerId: rowId(request) })
    return { screen: 'offres' }
  },
}
