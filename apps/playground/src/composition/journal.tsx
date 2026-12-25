import type { AuditEntry } from '@2nm-studio/better-billing/auditor'
import { useCallback, useEffect, useState } from 'react'
import { useBilling } from '../layout.js'

const SHOWN = 30

const OUTCOMES = { done: 'faite', failed: 'en échec', refused: 'refusée' }

const hourOf = (time: string) => new Date(time).toLocaleTimeString('fr-FR')

export const JournalPage = () => {
  const billing = useBilling()
  const [entries, setEntries] = useState<readonly AuditEntry[]>()

  const [readAt, setReadAt] = useState<string>()

  const read = useCallback(async () => {
    setEntries(await billing.auditor.list({ limit: SHOWN }))
    setReadAt(new Date().toLocaleTimeString('fr-FR'))
  }, [billing])

  useEffect(() => {
    void read()
  }, [read])

  return (
    <>
      <h1>Journal</h1>
      <p>
        Ce que le plugin <code>auditor</code> a enregistré des pages Composition à Événements : qui,
        quoi, sur quel objet, avec quel résultat. Les lectures réussies n'y sont pas, ni les pages
        qui ont leur propre base (factures, paiement, abonnements).
      </p>
      <section aria-labelledby="entries-title">
        <h2 id="entries-title">Les {SHOWN} dernières actions</h2>
        <button onClick={read} type="button">
          Relire
        </button>
        {readAt ? (
          <output className="muted">
            {' '}
            Relu à {readAt} : {entries?.length ?? 0} action(s).
          </output>
        ) : null}
        {entries?.length ? (
          <div className="events">
            <table>
              <thead>
                <tr>
                  <th scope="col">heure</th>
                  <th scope="col">action</th>
                  <th scope="col">arrivée par</th>
                  <th scope="col">acteur</th>
                  <th scope="col">cible</th>
                  <th scope="col">résultat</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>{hourOf(entry.time)}</td>
                    <td>{entry.operation}</td>
                    <td>{entry.origin}</td>
                    <td>{entry.actorId}</td>
                    <td>{entry.targetId ? `${entry.targetType} ${entry.targetId}` : null}</td>
                    <td className={entry.outcome === 'done' ? undefined : 'result-error'}>
                      {OUTCOMES[entry.outcome]}
                      {entry.errorCode ? ` : ${entry.errorCode}` : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="result muted">
            Rien encore. Faites un essai sur une autre page, puis revenez.
          </p>
        )}
      </section>
    </>
  )
}
