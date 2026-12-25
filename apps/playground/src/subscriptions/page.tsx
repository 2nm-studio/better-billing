import { BillingError } from '@2nm-studio/better-billing'
import { useEffect, useState, useTransition } from 'react'
import { advanceClock, clock } from '../composition/clock.js'
import { billing, FEATURES, plan } from './billing.js'
import type { TrialData } from './trial.js'
import { readTrial, Trial } from './trial.js'

const clinic = { id: 'akwa', type: 'company' }
const PEOPLE = [
  { name: 'Awa', ref: { id: 'awa', type: 'user' } },
  { name: 'Bruno', ref: { id: 'bruno', type: 'user' } },
  { name: 'Chantal', ref: { id: 'chantal', type: 'user' } },
] as const
const TAKES = [
  { amount: 5000, feature: 'credits', label: 'Prendre 5 000 crédits' },
  { amount: 800, feature: 'storage', label: 'Stocker 800 Mo' },
  { amount: 1, feature: 'projects', label: 'Créer un projet' },
] as const
const STATUS = {
  active: 'active',
  expired: 'expirée',
  pending: 'en attente du paiement',
  trialing: 'en essai',
}
const TAKEN = { released: 'rendu', reserved: 'réservé', used: 'pris' }

/** Le temps qu'un paiement met ici à être confirmé. */
const LATE = 5 * 86_400_000

const money = (amount: number, currency: string) => `${amount.toLocaleString('fr')} ${currency}`
const day = (at: string) => new Date(at).toLocaleDateString('fr')
const nameOf = (id: string | undefined) =>
  PEOPLE.find(({ ref }) => ref.id === id)?.name ?? 'la clinique'
const labelOf = (key: string) => FEATURES.find((feature) => feature.key === key)?.label ?? key
const newKey = () => crypto.randomUUID()

const read = async () => {
  const [subscribed, pools, journal, ...rights] = await Promise.all([
    billing.subscriptions.list({ limit: 1, subscriber: clinic }),
    billing.entitlements.listSeatPools({ customer: clinic }),
    billing.entitlements.listConsumptions({ customer: clinic, limit: 20 }),
    ...PEOPLE.map(({ ref }) => billing.entitlements.list({ beneficiary: ref, customer: clinic })),
  ])
  return {
    journal: journal.rows,
    trial: await readTrial(),
    pool: pools[0],
    rights: rights.map(({ rows }) => rows),
    subscription: subscribed.rows[0],
  }
}

type Data = Awaited<ReturnType<typeof read>>
type Due = NonNullable<NonNullable<Data['subscription']>['duePeriod']>

/** Au guichet : déclaré puis confirmé, et la période devient active. */
const pay = async (period: Due) => {
  const { attemptId } = await billing.payments.manual.declare({
    ...period.amount,
    payer: clinic,
    reference: `guichet-${period.id}`,
    target: { id: period.id, type: 'subscription-period' },
  })
  await billing.payments.manual.confirm({ attemptId })
  await billing.$processEvents()
}

/** Un appel, puis tout est relu : le refus métier s'affiche tel quel. */
const useCalls = () => {
  const [data, setData] = useState<Omit<Data, 'trial'> & { trial: TrialData | undefined }>({
    journal: [],
    pool: undefined,
    rights: [],
    subscription: undefined,
    trial: undefined,
  })
  const [message, setMessage] = useState<{ failed: boolean; text: string }>()
  const [pending, start] = useTransition()
  const run = (call: () => Promise<string>) => {
    start(async () => {
      try {
        setMessage({ failed: false, text: await call() })
      } catch (error) {
        if (!(error instanceof BillingError)) {
          throw error
        }
        setMessage({ failed: true, text: error.message })
      }
      setData(await read())
    })
  }
  useEffect(() => {
    start(async () => setData(await read()))
  }, [])
  return { data, message, pending, run }
}

type Calls = ReturnType<typeof useCalls>

const Subscription = ({ data: { subscription }, pending, run }: Calls) => {
  const due = subscription?.duePeriod
  const settled = subscription?.status === 'active' && !due
  return (
    <section aria-labelledby="subscription-title">
      <h2 id="subscription-title">Abonnement de la clinique</h2>
      <p>
        {subscription
          ? `${subscription.quantity} places, ${STATUS[subscription.status]}${subscription.paidUntil ? `, payé jusqu'au ${day(subscription.paidUntil)}` : ''}.`
          : 'Pas encore abonnée.'}
      </p>
      <form>
        <button
          disabled={pending || Boolean(subscription)}
          onClick={() =>
            run(async () => {
              const { period } = await billing.subscriptions.subscribe({
                planVersionId: plan.planVersionId,
                quantity: 2,
                subscriber: clinic,
              })
              return `Souscrit : ${money(period.amount.amountMinor, period.amount.currency)} à payer.`
            })
          }
          type="button"
        >
          Souscrire 2 places
        </button>
        <button
          disabled={pending || !due}
          onClick={() =>
            run(async () => {
              if (!due) {
                return 'Rien à payer.'
              }
              await pay(due)
              return `Payé : ${money(due.amount.amountMinor, due.amount.currency)}.`
            })
          }
          type="button"
        >
          {due ? `Payer ${money(due.amount.amountMinor, due.amount.currency)}` : 'Payer'}
        </button>
        <button
          disabled={pending || !settled}
          onClick={() =>
            run(async () => {
              const period = await billing.subscriptions.addSeats({
                quantity: 1,
                subscriptionId: subscription?.id ?? '',
              })
              return `Une place de plus, au prorata : ${money(period.amount.amountMinor, period.amount.currency)}.`
            })
          }
          type="button"
        >
          Ajouter une place
        </button>
        <button
          disabled={pending || !due}
          onClick={() =>
            run(() => {
              advanceClock(LATE)
              return Promise.resolve(
                `Nous sommes le ${day(clock().toISOString())} : un paiement confirmé maintenant compte à partir d’aujourd’hui.`,
              )
            })
          }
          type="button"
        >
          Laisser passer 5 jours
        </button>
        <button
          disabled={pending || !settled}
          onClick={() =>
            run(async () => {
              const period = await billing.subscriptions.renew({
                subscriptionId: subscription?.id ?? '',
              })
              await pay(period)
              const paidUntil = subscription?.paidUntil
              if (paidUntil) {
                advanceClock(Date.parse(paidUntil) - clock().getTime() + 1000)
              }
              return 'Mois suivant payé : les crédits repartent, le stockage et les projets restent.'
            })
          }
          type="button"
        >
          Passer au mois suivant
        </button>
      </form>
    </section>
  )
}

const Seats = ({ data: { pool }, pending, run }: Calls) => (
  <section aria-labelledby="seats-title">
    <h2 id="seats-title">Places</h2>
    {pool ? (
      <>
        <p>
          {pool.used} occupée{pool.used > 1 ? 's' : ''} sur {pool.size}. Payer une place ne la donne
          à personne : l’application l’attribue.
        </p>
        <div className="events">
          <table>
            <thead>
              <tr>
                <th scope="col">personne</th>
                <th scope="col">place</th>
                <th scope="col">action</th>
              </tr>
            </thead>
            <tbody>
              {PEOPLE.map(({ name, ref }) => {
                const seat = pool.holders.find(({ beneficiary }) => beneficiary.id === ref.id)?.seat
                const call = { beneficiary: ref, poolId: pool.id }
                return (
                  <tr key={ref.id}>
                    <th scope="row">{name}</th>
                    <td>{seat ? `n° ${seat}` : 'aucune'}</td>
                    <td>
                      <button
                        aria-label={
                          seat ? `Libérer la place de ${name}` : `Donner une place à ${name}`
                        }
                        disabled={pending}
                        onClick={() =>
                          run(async () => {
                            if (seat) {
                              await billing.entitlements.releaseSeat(call)
                              return `La place de ${name} est libre.`
                            }
                            await billing.entitlements.assignSeat(call)
                            return `${name} a une place.`
                          })
                        }
                        type="button"
                      >
                        {seat ? 'Libérer' : 'Donner une place'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </>
    ) : (
      <p className="result muted">Les places arrivent avec la première période payée.</p>
    )}
  </section>
)

const cell = (right: Data['rights'][number][number] | undefined) => {
  if (!right) {
    return 'non'
  }
  if (right.limit !== null) {
    return `${right.remaining?.toLocaleString('fr')} / ${right.limit.toLocaleString('fr')}`
  }
  if (!right.allowed) {
    return 'non'
  }
  return right.type === 'value' ? String(right.value) : 'oui'
}

const Rights = ({ data: { rights }, pending, run }: Calls) => {
  const [who, setWho] = useState<string>(PEOPLE[0].ref.id)
  return (
    <section aria-labelledby="rights-title">
      <h2 id="rights-title">Ce que chacun a</h2>
      <p>Pour ce qui se compte : reste / limite.</p>
      <div className="events">
        <table>
          <thead>
            <tr>
              <th scope="col">feature</th>
              {PEOPLE.map(({ name, ref }) => (
                <th key={ref.id} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FEATURES.map((feature) => (
              <tr key={feature.key}>
                <th scope="row">{feature.label}</th>
                {PEOPLE.map(({ ref }, person) => (
                  <td key={ref.id}>
                    {cell(rights[person]?.find((right) => right.feature === feature.key))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form>
        <label>
          Agir pour
          <select onChange={(event) => setWho(event.target.value)} value={who}>
            {PEOPLE.map(({ name, ref }) => (
              <option key={ref.id} value={ref.id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {TAKES.map(({ amount, feature, label }) => (
          <button
            disabled={pending}
            key={feature}
            onClick={() =>
              run(async () => {
                await billing.entitlements.consume({
                  amount,
                  beneficiary: { id: who, type: 'user' },
                  customer: clinic,
                  feature,
                  operationKey: newKey(),
                  product: 'studio',
                })
                return `${label} pour ${nameOf(who)} : accepté.`
              })
            }
            type="button"
          >
            {label}
          </button>
        ))}
      </form>
    </section>
  )
}

const Journal = ({ data: { journal }, pending, run }: Calls) => (
  <section aria-labelledby="journal-title">
    <h2 id="journal-title">Journal des consommations</h2>
    {journal.length === 0 ? (
      <p className="result muted">Rien de consommé.</p>
    ) : (
      <div className="events">
        <table>
          <thead>
            <tr>
              <th scope="col">le</th>
              <th scope="col">qui</th>
              <th scope="col">quoi</th>
              <th scope="col">quantité</th>
              <th scope="col">état</th>
              <th scope="col">action</th>
            </tr>
          </thead>
          <tbody>
            {journal.map((line) => (
              <tr key={`${line.operationKey}-${line.feature}`}>
                <td>{day(line.at)}</td>
                <td>{nameOf(line.beneficiary?.id)}</td>
                <td>{labelOf(line.feature)}</td>
                <td>{line.amount.toLocaleString('fr')}</td>
                <td>{TAKEN[line.status]}</td>
                <td>
                  {line.feature !== 'credits' && line.status === 'used' ? (
                    <button
                      aria-label={`Rendre ${line.amount} de ${labelOf(line.feature)}`}
                      disabled={pending}
                      onClick={() =>
                        run(async () => {
                          await billing.entitlements.release({
                            operationKey: line.operationKey,
                          })
                          return `Rendu : ${labelOf(line.feature)}.`
                        })
                      }
                      type="button"
                    >
                      Rendre
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </section>
)

export const SubscriptionsPage = () => {
  const calls = useCalls()
  const { message } = calls

  return (
    <>
      <h1>Abonnements</h1>
      <p>
        Les plugins officiels <code>catalog</code>, <code>subscriptions</code> et{' '}
        <code>entitlements</code> : le plan Studio Pro à 20 000 XAF par place et par mois, chaque
        place avec 20 000 crédits IA et 1 024 Mo mis en commun.
      </p>
      {message ? (
        <output className={message.failed ? 'result result-error' : 'result'}>
          {message.text}
        </output>
      ) : (
        <output className="result muted">Pas encore appelé.</output>
      )}
      <Subscription {...calls} />
      <Seats {...calls} />
      <Rights {...calls} />
      <Journal {...calls} />
      <Trial data={calls.data.trial} pending={calls.pending} run={calls.run} />
    </>
  )
}
