// Événements : ce que Billing raconte au reste de votre système, et ce qu'il fait tout seul.
import { useEffect, useState } from 'react'
import { act, read } from '../factures/client.js'
import type { eventState } from '../server/evenements.js'
import { CHANGED, Said, Scenario, Step, useRun } from './scenario.js'

type State = Awaited<ReturnType<typeof eventState>>

const useEvents = () => {
  const [state, setState] = useState<State>({
    dispatches: [],
    hooks: [],
    tasks: [],
    watching: false,
  })
  useEffect(() => {
    const load = async () => setState(await read<State>('/app/events'))
    load()
    addEventListener(CHANGED, load)
    return () => removeEventListener(CHANGED, load)
  }, [])
  return state
}

const Received = ({ state }: { state: State }) => (
  <div className="card">
    <p>
      <strong>Envoyés par Billing</strong>
    </p>
    <ul>
      {state.dispatches.map(({ eventType, id, lastError, responseStatus, status, tries }) => (
        <li key={id}>
          {eventType} · {status} · {tries} essai(s)
          {responseStatus ? ` · réponse ${responseStatus}` : ''}
          {lastError ? ` · ${lastError}` : ''}
        </li>
      ))}
    </ul>
    <p>
      <strong>Reçus par votre comptabilité</strong>
    </p>
    <ul>
      {state.hooks.map(({ at, body, headers }) => (
        <li key={at}>
          <code>{body.slice(0, 120)}…</code>
          <br />
          <span className="muted">signé : {headers.join(', ')}</span>
        </li>
      ))}
    </ul>
  </div>
)

const Webhook = () => {
  const calls = useRun()
  const { pending, run } = calls
  const state = useEvents()
  return (
    <ol className="steps">
      <Step what="Votre comptabilité veut savoir quand un paiement arrive : donnez son adresse.">
        <button disabled={pending} onClick={() => run(() => act('watch'))} type="button">
          Enregistrer l’adresse
        </button>
      </Step>
      <Step what="Un client paie.">
        <button
          disabled={pending || !state.watching}
          onClick={() => run(() => act('payNow'))}
          type="button"
        >
          Faire payer une facture
        </button>
        <Received state={state} />
      </Step>
      <Step what="Elle tombe en panne, un client paie, puis elle revient : rien n’est perdu.">
        <button
          disabled={pending}
          onClick={() => run(() => act('receiver', { mode: 'down' }))}
          type="button"
        >
          Mettre en panne
        </button>
        <button
          disabled={pending || !state.watching}
          onClick={() => run(() => act('payNow'))}
          type="button"
        >
          Faire payer une facture
        </button>
        <button
          disabled={pending}
          onClick={() => run(() => act('receiver', { mode: 'up' }))}
          type="button"
        >
          Réparer
        </button>
        <button disabled={pending} onClick={() => run(() => act('retry'))} type="button">
          Laisser Billing réessayer
        </button>
        <Said said={calls.said} />
      </Step>
    </ol>
  )
}

const Tasks = () => {
  const calls = useRun()
  const state = useEvents()
  return (
    <>
      <ul>
        {state.tasks.map(({ cron, name }) => (
          <li key={name}>
            <code>{name}</code> <span className="muted">({cron})</span>{' '}
            <button
              disabled={calls.pending}
              onClick={() => calls.run(() => act('runTask', { key: name }))}
              type="button"
            >
              Exécuter
            </button>
          </li>
        ))}
      </ul>
      <Said said={calls.said} />
    </>
  )
}

export const EventsPage = () => (
  <>
    <h1>Événements</h1>
    <p>
      Chaque fait (facture émise, paiement reçu) est un événement. Vos modules l’écoutent, les
      plugins <code>webhooks</code> et <code>workflows</code> le portent plus loin.
    </p>
    <Scenario
      admin="webhooks"
      code={`webhooks({ sends: paymentEvents, secret })
await billing.webhooks.createDestination({ events: ['billing.payment.succeeded'], url })`}
      story="Un autre logiciel doit réagir à un paiement."
      title="Prévenir votre comptabilité"
    >
      <Webhook />
    </Scenario>
    <Scenario
      admin="taches"
      code={`for (const { name, cron } of billing.$tasks) {
  scheduler.add(cron, () => billing.$runTask(name))
}`}
      story="Relances, échéances, nouveaux essais : quelqu’un doit les lancer. C’est votre planificateur."
      title="Les tâches planifiées"
    >
      <Tasks />
    </Scenario>
  </>
)
