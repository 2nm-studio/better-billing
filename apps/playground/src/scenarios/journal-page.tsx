// Le journal : qui a fait quoi, sur toutes les pages.
import type { AuditEntry } from '@2nm-studio/better-billing/auditor'
import { useEffect, useState } from 'react'
import { read } from '../factures/client.js'
import { CHANGED } from './hooks.js'
import { Scenario } from './scenario.js'

const OUTCOMES = { done: 'faite', failed: 'en échec', refused: 'refusée' }

export const JournalPage = () => {
  const [entries, setEntries] = useState<readonly AuditEntry[]>([])
  useEffect(() => {
    const load = async () => setEntries(await read<AuditEntry[]>('/app/journal'))
    load()
    addEventListener(CHANGED, load)
    addEventListener('focus', load)
    return () => {
      removeEventListener(CHANGED, load)
      removeEventListener('focus', load)
    }
  }, [])
  return (
    <>
      <h1>Journal</h1>
      <p>
        Le plugin <code>auditor</code> : vous n’écrivez rien, chaque action est notée avec son
        auteur et son résultat.
      </p>
      <Scenario
        admin="journal"
        code={`auditor() // c'est tout
await billing.auditor.list({ limit: 30 })`}
        story="« Qui a annulé cette facture ? » Jouez une situation ailleurs, puis revenez."
        title="Retrouver qui a fait quoi"
      >
        <div className="events">
          <table>
            <thead>
              <tr>
                <th scope="col">heure</th>
                <th scope="col">action</th>
                <th scope="col">arrivée par</th>
                <th scope="col">acteur</th>
                <th scope="col">résultat</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td>{new Date(entry.time).toLocaleTimeString('fr-FR')}</td>
                  <td>{entry.operation}</td>
                  <td>{entry.origin}</td>
                  <td>{entry.actorId}</td>
                  <td className={entry.outcome === 'done' ? undefined : 'result-error'}>
                    {OUTCOMES[entry.outcome]}
                    {entry.errorCode ? ` : ${entry.errorCode}` : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Scenario>
    </>
  )
}
