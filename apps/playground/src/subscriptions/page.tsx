// Abonnements : trois situations, sur l'application serveur.
import { useEffect, useState } from 'react'
import { act, read } from '../factures/client.js'
import { CHANGED, useRun, useStored } from '../scenarios/hooks.js'
import type { Run } from '../scenarios/scenario.js'
import { Said, Scenario, Step } from '../scenarios/scenario.js'
import { Commitment } from './commitment.js'

interface State {
  readonly due?: { amountMinor: number; currency: string }
  readonly features: { key: string; label: string; people: string[] }[]
  readonly holders: string[]
  readonly paidUntil: string | null
  readonly plan?: string
  readonly quantity: number
  readonly size: number
  readonly status: string
}

const STATUS: Record<string, string> = {
  active: 'actif',
  expired: 'expiré',
  pending: 'en attente du paiement',
  trialing: 'en essai',
}
const NAMES = ['Awa', 'Bruno']
const TAKES = [
  { amount: 5000, feature: 'credits', label: 'Awa prend 5 000 crédits' },
  { amount: 800, feature: 'storage', label: 'Awa stocke 800 Mo' },
  { amount: 1, feature: 'projects', label: 'Awa crée un projet' },
]

const Card = ({ customer }: { customer: string }) => {
  const [state, setState] = useState<State | null>(null)
  useEffect(() => {
    const load = async () =>
      setState(await read<State | null>(`/app/subscription?customer=${customer}`))
    load()
    addEventListener(CHANGED, load)
    return () => removeEventListener(CHANGED, load)
  }, [customer])
  if (!state) {
    return null
  }
  return (
    <div className="card">
      <p>
        <strong>{state.plan ?? `${state.quantity} places`}</strong> ·{' '}
        {STATUS[state.status] ?? state.status}
        {state.paidUntil ? ` · jusqu’au ${new Date(state.paidUntil).toLocaleDateString('fr')}` : ''}
        {state.due
          ? ` · à payer : ${state.due.amountMinor.toLocaleString('fr')} ${state.due.currency}`
          : ''}
        {state.size ? ` · ${state.holders.length} place(s) donnée(s) sur ${state.size}` : ''}
      </p>
      <div className="events">
        <table>
          <thead>
            <tr>
              <th scope="col">Ce que chacun a (reste / limite)</th>
              {NAMES.map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {state.features.map(({ key, label, people }) => (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td>{people[0]}</td>
                <td>{people[1]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const Button = ({
  calls: { pending, run },
  label,
  name,
  input,
  off = false,
  done,
}: {
  calls: Run
  label: string
  name: string
  input?: Parameters<typeof act>[1]
  off?: boolean
  done?: (customer: string) => void
}) => (
  <button
    disabled={pending || off}
    onClick={() =>
      run(async () => {
        const answer = await act(name, input)
        if (answer.customer) {
          done?.(answer.customer)
        }
        return answer
      })
    }
    type="button"
  >
    {label}
  </button>
)

const Team = ({
  customer,
  setCustomer,
}: {
  customer: string
  setCustomer: (id: string) => void
}) => {
  const calls = useRun()
  return (
    <ol className="steps">
      <Step what="Une entreprise souscrit Studio Pro : 2 places à 20 000 XAF par mois.">
        <Button calls={calls} done={setCustomer} label="Souscrire 2 places" name="subscribeTeam" />
      </Step>
      <Step what="Elle paie au guichet : l’abonnement devient actif, les places arrivent.">
        {customer ? <Card customer={customer} /> : null}
        <Button calls={calls} input={{ customer }} label="Payer" name="payDue" off={!customer} />
      </Step>
      <Step what="Payer une place ne la donne à personne : votre application l’attribue.">
        {NAMES.map((name) => (
          <Button
            calls={calls}
            input={{ customer, person: name.toLowerCase() }}
            key={name}
            label={`Donner ou reprendre la place de ${name}`}
            name="seat"
            off={!customer}
          />
        ))}
      </Step>
      <Step what="Une personne arrive : une place de plus, au prorata. Puis le mois suivant.">
        <Button
          calls={calls}
          input={{ customer }}
          label="Ajouter une place"
          name="addSeat"
          off={!customer}
        />
        <Button
          calls={calls}
          input={{ customer }}
          label="Payer le mois suivant"
          name="renew"
          off={!customer}
        />
        <Said said={calls.said} />
      </Step>
    </ol>
  )
}

const Usage = ({ customer }: { customer: string }) => {
  const calls = useRun()
  return customer ? (
    <>
      <Card customer={customer} />
      {TAKES.map(({ amount, feature, label }) => (
        <Button
          calls={calls}
          input={{ amount, customer, feature, person: 'awa' }}
          key={feature}
          label={label}
          name="consume"
        />
      ))}
      <Said said={calls.said} />
    </>
  ) : (
    <p className="muted">Jouez d’abord la première situation, et donnez une place à Awa.</p>
  )
}

const Trial = () => {
  const calls = useRun()
  const [customer, setCustomer] = useStored('trial.customer')
  return (
    <ol className="steps">
      <Step what="Un cabinet essaie Studio Solo pendant 14 jours, sans payer.">
        <Button calls={calls} done={setCustomer} label="Commencer un essai" name="subscribeTrial" />
        {customer ? <Card customer={customer} /> : null}
      </Step>
      <Step what="Le temps passe : des rappels partent. Payez avant la fin, ou le cabinet passe au plan gratuit.">
        <Button calls={calls} label="Avancer de 4 jours" name="later" off={!customer} />
        <Button
          calls={calls}
          input={{ customer }}
          label="Payer la suite"
          name="renew"
          off={!customer}
        />
        <Said said={calls.said} />
      </Step>
    </ol>
  )
}

export const SubscriptionsPage = () => {
  const [customer, setCustomer] = useStored('team.customer')
  return (
    <>
      <h1>Abonnements</h1>
      <p>
        Les plugins <code>catalog</code> (ce que vous vendez), <code>subscriptions</code> (qui paie
        quoi, à quel rythme) et <code>entitlements</code> (ce que chacun a le droit de faire).
      </p>
      <Scenario
        admin="abonnements"
        code={`const { period } = await billing.subscriptions.subscribe({
  planVersionId, quantity: 2, subscriber: { type: 'company', id },
})
await billing.entitlements.assignSeat({ poolId, beneficiary: { type: 'user', id: 'awa' } })`}
        story="Une équipe veut Studio pour plusieurs personnes."
        title="Une entreprise prend des places"
      >
        <Team customer={customer} setCustomer={setCustomer} />
      </Scenario>
      <Scenario
        admin="abonnements"
        code={`await billing.entitlements.consume({
  customer, beneficiary, product: 'studio', feature: 'credits', amount: 5000, operationKey,
})
// refusé au-delà de la limite : rien n'est débité`}
        story="Awa utilise le produit. Essayez de dépasser une limite."
        title="Consommer jusqu’à la limite"
      >
        <Usage customer={customer} />
      </Scenario>
      <Scenario
        admin="abonnements"
        code={`billing.subscriptions.createPlan({ trial: { every: { count: 14, unit: 'day' } }, fallbackPlanId })
workflows([trialRemindersWorkflow({ offsetsDays: [-7, -3, 0], to })])
await billing.$runTask('subscriptions.endTerms')`}
        story="On essaie avant de payer."
        title="Un essai gratuit qui se termine"
      >
        <Trial />
      </Scenario>
      <Scenario
        admin="abonnements"
        code={`await billing.subscriptions.subscribe({ planVersionId, duration: 12, installments: 12, subscriber })
await billing.subscriptions.renew({ subscriptionId }) // l’échéance suivante
await billing.subscriptions.scheduleChange({ subscriptionId, planVersionId: lighter })`}
        story="Un an avec remise, payé en douze fois."
        title="Un engagement payé chaque mois"
      >
        <Commitment />
      </Scenario>
    </>
  )
}
