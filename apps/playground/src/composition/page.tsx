import { useState } from 'react'
import { compose } from './compose.js'
import {
  Access,
  AddNote,
  Debts,
  EventLog,
  Http,
  Invoices,
  Listener,
  Renewal,
  Summary,
} from './exercises.js'
import { RegistryPanel } from './registry-panel.js'

export const CompositionPage = () => {
  const [{ composition, removed, run }, setState] = useState(() => {
    const nothing = { drizzle: false, notes: false }
    return { composition: compose(nothing), removed: nothing, run: 0 }
  })

  const recompose = (next: typeof removed) => {
    setState({ composition: compose(next), removed: next, run: run + 1 })
  }

  return (
    <main className="layout">
      <aside aria-label="Composition">
        <h2>Ce qui est composé</h2>
        <label className="switch">
          <input
            checked={removed.notes}
            onChange={(event) => recompose({ ...removed, notes: event.target.checked })}
            type="checkbox"
          />
          Retirer le plugin notes
        </label>
        <label className="switch">
          <input
            checked={removed.drizzle}
            onChange={(event) => recompose({ ...removed, drizzle: event.target.checked })}
            type="checkbox"
          />
          Retirer le code Drizzle de debts
        </label>
        <output className={composition.billing ? 'result' : 'result result-error'}>
          {composition.refusal ?? "Démarrage réussi : l'application est composée."}
        </output>
        {composition.billing ? <RegistryPanel registry={composition.billing.$registry} /> : null}
      </aside>

      <div>
        <h1>Composition des plugins</h1>
        <p>
          Cinq plugins témoins : <code>notes</code>, <code>digest</code> qui en dépend,{' '}
          <code>bills</code> qui a un propriétaire par facture, <code>debts</code> qui a son
          repository, et <code>renewals</code> qui a un champ de chaque type. Tout ce qui suit
          s'exécute réellement avec la bibliothèque, dans votre navigateur, sur une base PostgreSQL
          en mémoire : recharger la page l'efface.
        </p>
        {composition.billing ? (
          <div key={run}>
            <AddNote billing={composition.billing} />
            <Summary billing={composition.billing} />
            <Debts billing={composition.billing} />
            <Invoices billing={composition.billing} />
            <Renewal billing={composition.billing} />
            <Access billing={composition.billing} />
            <Http billing={composition.billing} />
            <EventLog />
            <Listener billing={composition.billing} />
          </div>
        ) : (
          <p>
            L'application ne démarre pas : le refus est affiché sous « Ce qui est composé ».
            Décochez la case pour continuer.
          </p>
        )}
      </div>
    </main>
  )
}
