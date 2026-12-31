// Notifications : trois situations, sur l'application serveur.
import { useEffect, useState } from 'react'
import { act, read } from '../factures/client.js'
import { CHANGED, useRun, useStored } from '../scenarios/hooks.js'
import { Said, Scenario, Step } from '../scenarios/scenario.js'
import type { Sent } from '../server/billing.js'

interface Notification {
  readonly attempts: number
  readonly error?: string | null
  readonly status: 'failed' | 'pending' | 'rejected' | 'sent'
  readonly to: string
}

const STATUS = {
  failed: 'échec : à renvoyer',
  pending: 'en cours',
  rejected: 'refusé par la messagerie',
  sent: 'envoyé',
}

const State = ({ name }: { name: string }) => {
  const [sent, setSent] = useState<Notification | null>(null)
  useEffect(() => {
    const load = async () => setSent(await read<Notification | null>(`/app/message?key=${name}`))
    load()
    addEventListener(CHANGED, load)
    return () => removeEventListener(CHANGED, load)
  }, [name])
  return sent ? (
    <p className="card">
      À {sent.to} : <strong>{STATUS[sent.status]}</strong>, {sent.attempts} essai(s)
      {sent.error ? ` · ${sent.error}` : ''}
    </p>
  ) : null
}

const Broken = ({ mode, name }: { mode: 'down' | 'refuses'; name: string }) => {
  const calls = useRun()
  const { pending, run } = calls
  const [key, setKey] = useStored(name)
  const send = (same: boolean) =>
    run(async () => {
      const done = await act('send', same ? { key } : {})
      setKey(done.key ?? '')
      return done
    })
  return (
    <ol className="steps">
      <Step
        what={
          mode === 'down' ? 'La messagerie tombe en panne.' : 'La messagerie rejette l’adresse.'
        }
      >
        <button disabled={pending} onClick={() => run(() => act('mailer', { mode }))} type="button">
          {mode === 'down' ? 'Mettre en panne' : 'Faire rejeter'}
        </button>
      </Step>
      <Step what="Votre application envoie son message.">
        <button disabled={pending} onClick={() => send(false)} type="button">
          Envoyer le rappel de rendez-vous
        </button>
        {key ? <State name={key} /> : null}
      </Step>
      <Step what="La messagerie revient. Redemandez avec la même clé : il part une fois, jamais deux.">
        <button
          disabled={pending}
          onClick={() => run(() => act('mailer', { mode: 'up' }))}
          type="button"
        >
          Réparer la messagerie
        </button>
        <button disabled={pending || !key} onClick={() => send(true)} type="button">
          Redemander le même envoi
        </button>
        <Said said={calls.said} />
      </Step>
    </ol>
  )
}

const Automatic = () => {
  const calls = useRun()
  const { pending, run } = calls
  const [sent, setSent] = useState<Sent[]>([])
  return (
    <>
      <button
        disabled={pending}
        onClick={() =>
          run(async () => {
            const done = await act('issue')
            setSent((await read<{ sent: Sent[] }>('/app/state')).sent.slice(0, 3))
            return done
          })
        }
        type="button"
      >
        Émettre une facture
      </button>
      <Said said={calls.said} />
      {sent.length > 0 ? (
        <ul>
          {sent.map(({ attachment, key, subject, to }) => (
            <li key={key}>
              {subject}, à {to}
              {attachment ? ` · pièce jointe ${attachment}` : ''}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  )
}

export const NotificationsPage = () => (
  <>
    <h1>Notifications</h1>
    <p>
      Le plugin <code>notifications</code> : un envoi noté, suivi, jamais doublé. La messagerie est
      simulée, rien ne part de votre poste.
    </p>
    <Scenario
      admin="messages"
      code={`invoicing({ delivery: {} }) // la facture part avec son PDF
notifications({ channels: [email], from })`}
      story="Vous émettez une facture : le client la reçoit, sans code en plus."
      title="Une facture part toute seule"
    >
      <Automatic />
    </Scenario>
    <Scenario
      admin="messages"
      code={`const appointment = defineMessage({ id, channel: 'email', input, build })
await billing.notifications.send({
  ...appointment.compose({ day: 'lundi' }), to,
  key: 'rdv-awa-lundi', // même clé : jamais envoyé deux fois
})`}
      story="Votre fournisseur d’e-mails ne répond plus."
      title="La messagerie tombe en panne"
    >
      <Broken mode="down" name="notify.down" />
    </Scenario>
    <Scenario
      admin="messages"
      code={`send: () => Promise.resolve({ outcome: 'rejected', reason: 'adresse inconnue' })`}
      story="L’adresse n’existe pas : insister ne sert à rien."
      title="Une adresse refusée"
    >
      <Broken mode="refuses" name="notify.refused" />
    </Scenario>
  </>
)
