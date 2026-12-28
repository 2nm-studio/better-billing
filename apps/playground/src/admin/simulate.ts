/**
 * La simulation : des mois d'activité d'une clinique fictive, joués par les fonctions publiques
 * de Billing, jour après jour. Le journal, les messages et les rappels se remplissent d'eux-mêmes.
 */
import type { billing as Billing } from '../server/billing.js'
import { dateIn, travel } from './clock.js'
import { PEOPLE } from './people.js'

type Instance = typeof Billing

export interface Simulation {
  /** La durée simulée, jusqu'à aujourd'hui. */
  readonly days?: number
  /** La même graine rejoue la même histoire. */
  readonly seed?: number
}

export interface Report {
  readonly done: Record<string, number>
  readonly failed: Record<string, string>
}

const CARE = [
  ['Consultation générale', 10_000],
  ['Chambre, nuit', 15_000],
  ['Analyse sanguine', 12_500],
  ['Radiographie', 18_000],
  ['Kinésithérapie, séance', 7500],
  ['Vaccination', 6000],
  ['Échographie', 22_000],
] as const

/** Congruence linéaire : un hasard rejouable suffit ici. */
const randomOf = (seed: number) => {
  let state = seed % 2_147_483_647 || 1
  return (bound: number): number => {
    state = (state * 48_271) % 2_147_483_647
    return state % bound
  }
}

interface World {
  readonly billing: Instance
  readonly pick: <Item>(items: readonly Item[]) => Item | undefined
  readonly random: (bound: number) => number
  readonly report: Report
  readonly run: string
  step: number
}

/** Un geste refusé ne doit pas arrêter l'histoire : il est compté et raconté. */
const attempt = async <Result>(
  world: World,
  name: string,
  work: (key: string) => Promise<Result>,
): Promise<Result | undefined> => {
  world.step += 1
  try {
    const result = await work(`${world.run}-${world.step}`)
    world.report.done[name] = (world.report.done[name] ?? 0) + 1
    return result
  } catch (error) {
    world.report.failed[name] = error instanceof Error ? error.message : String(error)
  }
}

const someone = (world: World) => {
  const person = world.pick(PEOPLE) ?? PEOPLE[0]
  return {
    details: {
      emails: person?.emails ?? [],
      name: `${person?.firstName} ${person?.lastName}`,
    },
    ref: { id: person?.id ?? 'p-42', type: 'patient' },
  }
}

const lines = (world: World) =>
  Array.from({ length: 1 + world.random(3) }, () => {
    const [description, unitAmountMinor] = world.pick(CARE) ?? CARE[0]
    return { description, quantity: 1 + world.random(2), unitAmountMinor }
  })

const product = async (world: World, key: string, name: string, feature: string, label: string) => {
  const { billing } = world
  await attempt(world, 'produit', () =>
    billing.catalog.createProduct({ key, kind: 'service', name }),
  )
  await attempt(world, 'fonctionnalité', () =>
    billing.catalog.addFeature({
      key: feature,
      name: { fr: label },
      productKey: key,
      type: 'consumable',
    }),
  )
  await attempt(world, 'publication', () => billing.catalog.publishProduct({ key }))
}

/** Le catalogue et les plans : posés une fois, au début de l'histoire. */
const foundations = async (world: World) => {
  const { billing } = world
  await attempt(world, 'destination', () =>
    billing.webhooks.createDestination({
      events: ['billing.payment.succeeded'],
      url: 'https://compta.clinique.invalid/hooks',
    }),
  )
  await product(world, 'suivi', 'Suivi santé', 'consultations', 'Consultations')
  await product(world, 'teleconsultation', 'Téléconsultation', 'minutes', 'Minutes')
  await attempt(world, 'produit', () =>
    billing.catalog.createProduct({ key: 'bilan', kind: 'service', name: 'Bilan annuel' }),
  )
  const monthly = (name: string, amountMinor: number, key: string, feature: string) =>
    attempt(world, 'plan', () =>
      billing.subscriptions.createPlan({
        every: { count: 1, unit: 'month' },
        name,
        price: { amountMinor, currency: 'XAF' },
        products: [{ includes: { [feature]: { reset: 'month', value: 12 } }, key }],
        visibility: 'public',
      }),
    )
  const follow = await monthly('Suivi mensuel', 20_000, 'suivi', 'consultations')
  const remote = await monthly('Télésanté', 8000, 'teleconsultation', 'minutes')
  const company = await attempt(world, 'plan', () =>
    billing.subscriptions.createPlan({
      every: { count: 1, unit: 'month' },
      name: 'Équipe entreprise',
      per: 'seat',
      price: { amountMinor: 15_000, currency: 'XAF' },
      products: [
        { includes: { consultations: { allocation: 'per-seat', value: 2 } }, key: 'suivi' },
      ],
      seats: { assignment: 'manual', reassignment: 'free' },
      visibility: 'public',
    }),
  )
  return { company, follow, remote }
}
type Plans = Awaited<ReturnType<typeof foundations>>

const invoice = async (world: World) => {
  const { billing } = world
  const recipient = someone(world)
  const issued = await attempt(world, 'facture', (key) =>
    billing.invoicing.issue({
      dueOn: dateIn(7 + world.random(20)),
      idempotencyKey: key,
      lines: lines(world),
      recipient,
    }),
  )
  if (!issued) {
    return
  }
  const target = { id: issued.invoiceId, type: 'invoice' }
  const fate = world.random(10)
  if (fate < 2) {
    return
  }
  if (fate === 2) {
    await attempt(world, 'avoir', (key) =>
      billing.invoicing.issueCreditNote({
        idempotencyKey: key,
        invoiceId: issued.invoiceId,
        lines: [{ description: 'Geste commercial', quantity: 1, unitAmountMinor: 2000 }],
        reason: 'Attente trop longue',
      }),
    )
    return
  }
  const declared = await attempt(world, 'paiement déclaré', () =>
    billing.payments.manual.declare({
      amountMinor: fate < 5 ? Math.min(5000, issued.totalMinor) : issued.totalMinor,
      currency: 'XAF',
      payer: recipient.ref,
      reference: `VIR-${world.step}`,
      target,
    }),
  )
  if (!declared || fate === 3) {
    return
  }
  const { attemptId } = declared
  await (fate === 4
    ? attempt(world, 'paiement rejeté', () =>
        billing.payments.manual.reject({ attemptId, note: 'Virement introuvable' }),
      )
    : attempt(world, 'paiement confirmé', () => billing.payments.manual.confirm({ attemptId })))
  // De temps en temps, l'argent repart.
  if (fate === 9) {
    // Un avoir sur une facture déjà payée laisse un trop-perçu à rendre.
    await attempt(world, 'avoir', (key) =>
      billing.invoicing.issueCreditNote({
        idempotencyKey: key,
        invoiceId: issued.invoiceId,
        lines: [{ description: 'Acte non réalisé', quantity: 1, unitAmountMinor: 1000 }],
        reason: 'Acte non réalisé',
      }),
    )
    await attempt(world, 'remboursement', (key) =>
      billing.invoicing.recordRefund({
        amountMinor: 1000,
        currency: 'XAF',
        idempotencyKey: key,
        method: 'cash',
        reason: 'Trop-perçu',
        source: { invoiceId: issued.invoiceId },
      }),
    )
  }
}

const quote = async (world: World) => {
  const { billing } = world
  const draft = await attempt(world, 'devis', (key) =>
    billing.invoicing.createQuoteDraft({
      idempotencyKey: key,
      lines: lines(world),
      recipient: someone(world),
      validUntil: dateIn(30),
    }),
  )
  const fate = world.random(5)
  if (!draft || fate === 0) {
    return
  }
  const { quoteId } = draft
  await attempt(world, 'devis émis', (key) =>
    billing.invoicing.issueQuote({ idempotencyKey: key, quoteId }),
  )
  if (fate === 1) {
    await attempt(world, 'devis annulé', () => billing.invoicing.cancelQuote({ quoteId }))
  }
  if (fate === 2) {
    await attempt(world, 'devis accepté', (key) =>
      billing.invoicing.convertQuote({ idempotencyKey: key, quoteId }),
    )
  }
}

const subscriber = async (world: World, plans: Plans) => {
  const { billing } = world
  const plan = world.random(2) === 0 ? plans.follow : plans.remote
  if (!plan) {
    return
  }
  const customer = someone(world).ref
  const made = await attempt(world, 'abonnement', () =>
    billing.subscriptions.subscribe({ planVersionId: plan.planVersionId, subscriber: customer }),
  )
  const period = made?.period
  if (!(made && period) || world.random(4) === 0) {
    return
  }
  await attempt(world, 'période payée', (key) =>
    billing.subscriptions.activatePeriod({ periodId: period.id, reference: key }),
  )
  const used = plan === plans.follow ? 'suivi' : 'teleconsultation'
  const feature = plan === plans.follow ? 'consultations' : 'minutes'
  await attempt(world, 'consommation', (key) =>
    billing.entitlements.consume({
      amount: 1 + world.random(3),
      beneficiary: customer,
      customer,
      feature,
      operationKey: key,
      product: used,
    }),
  )
  if (world.random(5) === 0) {
    await attempt(world, 'résiliation', () =>
      billing.subscriptions.cancel({ subscriptionId: made.subscription.id }),
    )
  }
}

/** Une entreprise prend des places et les donne : l'écran des places a de quoi montrer. */
const team = async (world: World, plans: Plans) => {
  const { billing } = world
  if (!plans.company) {
    return
  }
  const customer = { id: 'p-42', type: 'patient' }
  const { planVersionId } = plans.company
  const made = await attempt(world, 'abonnement', () =>
    billing.subscriptions.subscribe({ planVersionId, quantity: 4, subscriber: customer }),
  )
  const period = made?.period
  if (!period) {
    return
  }
  await attempt(world, 'période payée', (key) =>
    billing.subscriptions.activatePeriod({ periodId: period.id, reference: key }),
  )
  const pools = await billing.entitlements.listSeatPools({ customer })
  const [pool] = pools
  if (!pool) {
    return
  }
  await attempt(world, 'place', () =>
    billing.entitlements.assignSeat({
      beneficiary: { id: 'p-43', type: 'patient' },
      poolId: pool.id,
    }),
  )
  await attempt(world, 'place', () =>
    billing.entitlements.assignSeat({
      beneficiary: { id: 'p-44', type: 'patient' },
      poolId: pool.id,
    }),
  )
}

const offer = async (world: World, plans: Plans) => {
  const { billing } = world
  const from = plans.follow?.planVersionId
  if (!from) {
    return
  }
  await attempt(world, 'offre', () =>
    billing.subscriptions.createOffer({
      from,
      price: { amountMinor: 16_000, currency: 'XAF' },
      subscriber: someone(world).ref,
      validUntil: new Date(`${dateIn(20)}T23:59:59Z`).toISOString(),
    }),
  )
}

const paymentLink = async (world: World) => {
  const { billing } = world
  const recipient = someone(world)
  const issued = await attempt(world, 'facture', (key) =>
    billing.invoicing.issue({
      dueOn: dateIn(14),
      idempotencyKey: key,
      lines: lines(world),
      recipient,
    }),
  )
  if (issued) {
    await attempt(world, 'lien de paiement', () =>
      billing.checkout.createHostedSession({
        target: { id: issued.invoiceId, type: 'invoice' },
      }),
    )
  }
}

/** Des virements d'aujourd'hui, pas encore vérifiés par l'équipe. */
const awaiting = async (world: World) => {
  const { billing } = world
  const declaring = async () => {
    const recipient = someone(world)
    const issued = await attempt(world, 'facture', (key) =>
      billing.invoicing.issue({
        dueOn: dateIn(14),
        idempotencyKey: key,
        lines: lines(world),
        recipient,
      }),
    )
    if (issued) {
      await attempt(world, 'paiement à vérifier', (key) =>
        billing.payments.manual.declare({
          amountMinor: issued.totalMinor,
          currency: 'XAF',
          payer: recipient.ref,
          reference: key,
          target: { id: issued.invoiceId, type: 'invoice' },
        }),
      )
    }
  }
  await declaring()
  await declaring()
}

/** Ce qu'un serveur ferait la nuit : relayer les événements puis lancer les tâches dues. */
const overnight = async (world: World) => {
  const { billing } = world
  await attempt(world, 'événements relayés', () => billing.$processEvents())
  await Promise.all(
    billing.$tasks.map(({ name }) => attempt(world, 'tâche', () => billing.$runTask(name))),
  )
}

/** Les jours se suivent : un geste ne commence qu'après celui de la veille. */
const inTurn = async (
  from: number,
  until: number,
  work: (day: number) => Promise<void>,
): Promise<void> => {
  if (from < until) {
    await work(from)
    await inTurn(from + 1, until, work)
  }
}

let runs = 0

export const simulate = async (
  billing: Instance,
  { days = 90, seed = 7 }: Simulation = {},
): Promise<Report> => {
  runs += 1
  const random = randomOf(seed + runs - 1)
  const world: World = {
    billing,
    pick: (items) => items[random(items.length)],
    random,
    report: { done: {}, failed: {} },
    run: `sim-${runs}`,
    step: 0,
  }
  try {
    travel(days)
    // Une seconde simulation ajoute de l'activité sur le catalogue déjà posé.
    const plans = await foundations(world)
    await inTurn(0, days, async (day) => {
      travel(days - day - 1)
      if (day % 3 === 0) {
        await invoice(world)
      }
      if (day % 9 === 1) {
        await quote(world)
      }
      if (day % 11 === 2) {
        await subscriber(world, plans)
      }
      // Assez récente pour que ses places soient encore ouvertes.
      if (day === Math.max(days - 12, 0)) {
        await team(world, plans)
      }
      if (day % 7 === 0) {
        await overnight(world)
      }
    })
    travel(0)
    await offer(world, plans)
    await awaiting(world)
    await paymentLink(world)
    await overnight(world)
  } finally {
    travel(0)
  }
  return world.report
}
