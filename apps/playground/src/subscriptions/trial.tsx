import { advanceClock } from '../composition/clock.js'
import { billing, outbox, trialPlan } from './billing.js'

export const cabinet = { id: 'bonanjo', type: 'company' }
const dina = { id: 'dina', type: 'user' }
const DAY = 86_400_000
const SHOWN = ['export', 'projects'] as const

export const readTrial = async () => {
  const [{ rows }, product, ...rights] = await Promise.all([
    billing.subscriptions.list({ limit: 1, subscriber: cabinet }),
    billing.catalog.getProduct({ key: 'studio' }),
    ...SHOWN.map((feature) =>
      billing.entitlements.check({
        beneficiary: dina,
        customer: cabinet,
        feature,
        product: 'studio',
      }),
    ),
  ])
  const nameOf = (key: string) =>
    product?.features.find((feature) => feature.key === key)?.name?.fr ?? key
  return {
    rights: SHOWN.map((key, index) => ({
      allowed: rights[index]?.allowed ?? false,
      limit: rights[index]?.limit,
      name: nameOf(key),
    })),
    reminders: outbox.map(({ content, key }) => ({ key, text: content.text })),
    subscription: rows[0],
  }
}

export type TrialData = Awaited<ReturnType<typeof readTrial>>

const payRenewal = async (subscriptionId: string) => {
  const period = await billing.subscriptions.renew({ subscriptionId })
  const { attemptId } = await billing.payments.manual.declare({
    ...period.amount,
    payer: cabinet,
    reference: `guichet-${period.id}`,
    target: { id: period.id, type: 'subscription-period' },
  })
  await billing.payments.manual.confirm({ attemptId })
  await billing.$processEvents()
}

interface TrialProps {
  readonly data: TrialData | undefined
  readonly pending: boolean
  readonly run: (call: () => Promise<string>) => void
}

export const Trial = ({ data, pending, run }: TrialProps) => {
  const subscription = data?.subscription
  const id = subscription?.id ?? ''
  const plan = subscription?.planVersionId === trialPlan.planVersionId ? 'Essai' : 'Découverte'
  return (
    <section aria-labelledby="trial-title">
      <h2 id="trial-title">Essai gratuit du cabinet</h2>
      <p>
        {subscription
          ? `Plan ${plan}, ${subscription.status === 'trialing' ? 'en essai' : subscription.status}, jusqu'au ${new Date(subscription.paidUntil ?? 0).toLocaleDateString('fr')}.`
          : "14 jours d'essai. Sans paiement, le cabinet passe au plan Découverte, gratuit."}
      </p>
      <form>
        <button
          disabled={pending || Boolean(subscription)}
          onClick={() =>
            run(async () => {
              await billing.subscriptions.subscribe({
                planVersionId: trialPlan.planVersionId,
                subscriber: cabinet,
              })
              await billing.$processEvents()
              return 'Essai commencé : rien à payer.'
            })
          }
          type="button"
        >
          Commencer l'essai
        </button>{' '}
        <button
          disabled={pending || subscription?.status !== 'trialing'}
          onClick={() =>
            run(async () => {
              await payRenewal(id)
              return 'La suite est payée : elle commencera à la fin de l’essai.'
            })
          }
          type="button"
        >
          Payer la suite
        </button>{' '}
        <button
          disabled={pending || !subscription}
          onClick={() =>
            run(async () => {
              advanceClock(4 * DAY)
              await billing.$processEvents()
              await billing.$runTask('workflows.advance')
              await billing.$runTask('subscriptions.endTerms')
              await billing.$processEvents()
              return 'Quatre jours plus tard : les rappels et les échéances sont passés.'
            })
          }
          type="button"
        >
          Avancer de 4 jours
        </button>
      </form>
      <ul>
        {data?.rights.map(({ allowed, limit, name }) => (
          <li key={name}>
            {name} : {allowed ? (limit ?? 'oui') : 'non'}
          </li>
        ))}
      </ul>
      <h3>Messages envoyés au cabinet</h3>
      {data?.reminders.length ? (
        <ul>
          {data.reminders.map(({ key, text }) => (
            <li key={key}>{text}</li>
          ))}
        </ul>
      ) : (
        <p className="muted">Aucun pour l'instant : le premier part 7 jours avant la fin.</p>
      )}
    </section>
  )
}
