import { useState } from 'react'
import { compose } from './compose.js'
import { Access, AddNote, EventLog, Http, Listener, Summary } from './exercises.js'
import { RegistryPanel } from './registry-panel.js'

export const CompositionPage = () => {
  const [{ composition, run, withoutNotes }, setState] = useState(() => ({
    composition: compose(false),
    run: 0,
    withoutNotes: false,
  }))

  const recompose = (without: boolean) => {
    setState({ composition: compose(without), run: run + 1, withoutNotes: without })
  }

  return (
    <main className="layout">
      <aside aria-label="Composition">
        <h2>Ce qui est composé</h2>
        <label className="switch">
          <input
            checked={withoutNotes}
            onChange={(event) => recompose(event.target.checked)}
            type="checkbox"
          />
          Retirer le plugin notes
        </label>
        <output className={composition.billing ? 'result' : 'result result-error'}>
          {composition.refusal ?? "Démarrage réussi : l'application est composée."}
        </output>
        {composition.billing ? <RegistryPanel registry={composition.billing.$registry} /> : null}
      </aside>

      <div>
        <h1>Composition des plugins</h1>
        <p>
          Trois plugins témoins : <code>notes</code>, <code>digest</code> qui en dépend, et{' '}
          <code>bills</code> qui a un propriétaire par facture. Tout ce qui suit s'exécute
          réellement avec la bibliothèque, dans votre navigateur, sur une base PostgreSQL en mémoire
          : recharger la page l'efface.
        </p>
        {composition.billing ? (
          <div key={run}>
            <AddNote billing={composition.billing} />
            <Summary billing={composition.billing} />
            <Access billing={composition.billing} />
            <Http billing={composition.billing} />
            <EventLog />
            <Listener billing={composition.billing} />
          </div>
        ) : (
          <p>
            L'application ne démarre pas : <code>digest</code> a besoin de <code>notes</code>.
            Remettez le plugin pour continuer.
          </p>
        )}
      </div>
    </main>
  )
}
