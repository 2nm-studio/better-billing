import {
  Access,
  AddNote,
  Debts,
  Http,
  Invoices,
  Renewal,
  Summary,
} from './composition/exercises.js'
import { Catalogue } from './scenarios/catalogue.js'
import { Scenario } from './scenarios/scenario.js'
import { useBilling } from './use-billing.js'

const IN_BROWSER =
  'Ici, des plugins d’essai s’exécutent dans votre navigateur : recharger la page repart à zéro.'

export const CompositionPage = () => {
  const billing = useBilling()
  return (
    <>
      <h1>Composition des plugins</h1>
      <p>Better Billing ne fait que ce que vous branchez. Commencez par choisir.</p>
      <Scenario
        code="pnpm add @2nm-studio/better-billing"
        story="Vous démarrez : que voulez-vous que Billing fasse pour vous ?"
        title="Choisir ses plugins"
      >
        <Catalogue />
      </Scenario>
      <p className="muted">{IN_BROWSER}</p>
      <Scenario
        code={`const notes = () => definePlugin(contract, { commands, tables })
createBilling({ plugins: [notes()] })`}
        story="Un besoin à vous : des notes. Votre module se branche comme un plugin officiel."
        title="Écrire son propre plugin"
      >
        <AddNote billing={billing} />
      </Scenario>
      <Scenario
        code={`requires: [listNotes]
const all = await ctx.use(listNotes)({})`}
        story="Un résumé des notes : un module n’appelle que ce qu’il a déclaré."
        title="Faire travailler deux plugins ensemble"
      >
        <Summary billing={billing} />
      </Scenario>
    </>
  )
}

export const DataPage = () => {
  const billing = useBilling()
  return (
    <>
      <h1>Données</h1>
      <p>Vos plugins ont leurs tables, dans votre base. {IN_BROWSER}</p>
      <Scenario
        code={`export const repository = api.repository('debts', { whoOwes })
repository.drizzle(({ db, tables }) => ({ /* votre requête */ }))`}
        story="Fin de mois : vous facturez, puis demandez qui vous doit combien."
        title="Une question que l’écriture simple ne sait pas poser"
      >
        <Debts billing={billing} />
      </Scenario>
      <Scenario
        code={'await ctx.db.list(invoices, { where, sortBy, limit, offset })'}
        story="La liste grossit : trier, filtrer, paginer."
        title="Parcourir beaucoup de lignes"
      >
        <Invoices billing={billing} />
      </Scenario>
      <Scenario
        code={`table('renewal', { at: instant(), day: date(), total: bigint(), details: json() })`}
        story="Une date, un instant avec fuseau, un montant énorme : rien ne doit se déformer."
        title="Garder chaque type intact"
      >
        <Renewal billing={billing} />
      </Scenario>
    </>
  )
}

export const AccessPage = () => {
  const billing = useBilling()
  return (
    <>
      <h1>Accès et HTTP</h1>
      <p>Une seule règle d’accès, la vôtre. {IN_BROWSER}</p>
      <Scenario
        code={`createBilling({
  authorize: ({ action, caller, resource }) => caller.id === 'claire' || /* votre règle */,
})`}
        story="Une cliente lit ses factures, pas celles des autres."
        title="Décider qui a le droit"
      >
        <Access billing={billing} />
      </Scenario>
      <Scenario
        code={'const handler = billing.$handler({ caller: (request) => sessionOf(request) })'}
        story="La même fonction, appelée par le réseau : la règle s’applique pareil."
        title="Ouvrir une fonction par HTTP"
      >
        <Http billing={billing} />
      </Scenario>
    </>
  )
}
