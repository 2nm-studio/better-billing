import { BillingError } from '@2nm-studio/better-billing'
import { useState, useTransition } from 'react'
import { advanceClock } from '../composition/clock.js'
import { mailer, requestFor, requests } from './application.js'
import { billing } from './billing.js'

const PAGE = 20
const HOUR = 3_600_000

const MODES = [
  { label: 'fonctionne', value: 'up' },
  { label: 'est en panne', value: 'down' },
  { label: "refuse l'adresse", value: 'refuses' },
] as const

const STATUS = {
  failed: 'échec, à réessayer',
  pending: 'en cours',
  rejected: 'refusé',
  sent: 'envoyé',
}

const read = async () => ({
  notifications: await billing.notifications.list({ limit: PAGE }),
  received: [...mailer.received],
})

type Data = Awaited<ReturnType<typeof read>>

/** Un appel, puis les listes relues : le refus ou la panne s'affiche tel quel. */
const useCalls = () => {
  const [data, setData] = useState<Data>({ notifications: [], received: [] })
  const [message, setMessage] = useState<{ failed: boolean; text: string }>()
  const [pending, start] = useTransition()
  const run = (call: () => Promise<string>) => {
    start(async () => {
      try {
        setMessage({ failed: false, text: await call() })
      } catch (error) {
        if (!(error instanceof Error)) {
          throw error
        }
        const code = error instanceof BillingError ? `${error.code} : ` : ''
        setMessage({ failed: true, text: `${code}${error.message}` })
      }
      setData(await read())
    })
  }
  return { data, message, pending, run }
}

export const NotificationsPage = () => {
  const { data, message, pending, run } = useCalls()
  const [mode, setMode] = useState(mailer.mode)
  const [count, setCount] = useState(1)

  return (
    <>
      <h1>Notifications</h1>
      <p>
        Le plugin officiel <code>notifications</code> : un module de l'application émet une facture,
        puis envoie un e-mail à Awa depuis son écouteur. La messagerie est simulée, rien ne part.
      </p>
      <section aria-labelledby="send-title">
        <h2 id="send-title">Émettre et envoyer</h2>
        <fieldset>
          <legend>La messagerie</legend>
          {MODES.map(({ label, value }) => (
            <label className="switch" key={value}>
              <input
                checked={mode === value}
                name="mailer"
                onChange={() => {
                  mailer.mode = value
                  setMode(value)
                }}
                type="radio"
              />
              {label}
            </label>
          ))}
        </fieldset>
        <button
          disabled={pending}
          onClick={() => {
            const number = `F-${String(count).padStart(4, '0')}`
            setCount(count + 1)
            run(async () => {
              await billing.bills.issue({ number })
              return `${number} émise. L'envoi est noté dans le tableau.`
            })
          }}
          type="button"
        >
          Émettre une facture
        </button>
        <button
          disabled={pending}
          onClick={() =>
            run(async () => {
              advanceClock(HOUR)
              const report = await billing.$processEvents()
              return `Une heure plus tard : ${report.processed} envoi(s) repris avec succès, ${report.failed.length} encore en échec.`
            })
          }
          type="button"
        >
          Avancer d'une heure et réessayer
        </button>
        {message ? (
          <output className={message.failed ? 'result result-error' : 'result'}>
            {message.text}
          </output>
        ) : (
          <output className="result muted">Pas encore appelé.</output>
        )}
      </section>
      <section aria-labelledby="sends-title">
        <h2 id="sends-title">Envois</h2>
        {data.notifications.length === 0 ? (
          <p className="result muted">Aucun envoi.</p>
        ) : (
          <div className="events">
            <table>
              <thead>
                <tr>
                  <th scope="col">facture</th>
                  <th scope="col">à</th>
                  <th scope="col">état</th>
                  <th scope="col">essais</th>
                  <th scope="col">dernière erreur</th>
                  <th scope="col">même clé</th>
                </tr>
              </thead>
              <tbody>
                {data.notifications.map(({ attempts, error, key, status, to }) => {
                  const number = requests.get(key)?.number ?? ''
                  return (
                    <tr key={key}>
                      <td>{number}</td>
                      <td>{to}</td>
                      <td>{STATUS[status]}</td>
                      <td>{attempts}</td>
                      <td>{error}</td>
                      <td>
                        <button
                          aria-label={`Demander à nouveau l'envoi de ${number}`}
                          disabled={pending}
                          onClick={() =>
                            run(async () => {
                              const before = mailer.received.length
                              await billing.notifications.send(requestFor(key, number))
                              return mailer.received.length === before
                                ? `${number} : rien n'est reparti.`
                                : `${number} : envoyé.`
                            })
                          }
                          type="button"
                        >
                          Redemander
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section aria-labelledby="inbox-title">
        <h2 id="inbox-title">Ce que la messagerie a pris</h2>
        {data.received.length === 0 ? (
          <p className="result muted">Rien.</p>
        ) : (
          <ul>
            {data.received.map(({ content, key, to }) => (
              <li key={key}>
                {content.subject}, à {to} : {content.text}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
