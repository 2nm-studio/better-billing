import {
  Access,
  AddNote,
  Debts,
  EventLog,
  Http,
  Invoices,
  Listener,
  ManualSettlement,
  NotchPaySettlement,
  Renewal,
  ScheduledTasks,
  Summary,
  Workflows,
} from './composition/exercises.js'
import { useBilling } from './layout.js'

export const CompositionPage = () => {
  const billing = useBilling()
  return (
    <>
      <h1>Composition des plugins</h1>
      <p>
        Cinq plugins témoins : <code>notes</code>, <code>digest</code> qui en dépend,{' '}
        <code>bills</code> qui a un propriétaire par facture, <code>debts</code> qui a son
        repository, et <code>renewals</code> qui a un champ de chaque type. Tout s'exécute
        réellement avec la bibliothèque, dans votre navigateur, sur une base PostgreSQL en mémoire :
        changer de page la garde, recharger l'efface.
      </p>
      <AddNote billing={billing} />
      <Summary billing={billing} />
    </>
  )
}

export const DataPage = () => {
  const billing = useBilling()
  return (
    <>
      <h1>Données</h1>
      <p>Écrire, lire par le repository, trier et paginer, et les types de champ.</p>
      <Debts billing={billing} />
      <Invoices billing={billing} />
      <Renewal billing={billing} />
    </>
  )
}

export const AccessPage = () => {
  const billing = useBilling()
  return (
    <>
      <h1>Accès et HTTP</h1>
      <p>La même règle d'accès, appelée dans le code puis par HTTP.</p>
      <Access billing={billing} />
      <Http billing={billing} />
    </>
  )
}

export const PaymentsPage = () => {
  const billing = useBilling()
  return (
    <>
      <h1>Paiements</h1>
      <p>
        Le règlement manuel : l'argent circule hors de la bibliothèque, une personne le constate.
        Bruno doit 30 000 F CFA pour la facture <code>inv_42</code>.
      </p>
      <ManualSettlement billing={billing} />
      <NotchPaySettlement billing={billing} />
    </>
  )
}

export const EventsPage = () => {
  const billing = useBilling()
  return (
    <>
      <h1>Événements</h1>
      <p>Les notes ajoutées et les factures annulées sur les autres pages arrivent ici.</p>
      <EventLog />
      <Listener billing={billing} />
      <ScheduledTasks billing={billing} />
      <Workflows billing={billing} />
    </>
  )
}
