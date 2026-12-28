// L'annuaire : qui peut être facturé. Ces fiches sont les vôtres, pas celles de Billing.
import { useEffect, useState } from 'react'
import { act, read } from '../factures/client.js'
import type { directoryState } from '../server/annuaire.js'
import { CHANGED, useRun, useStored } from './hooks.js'
import { InvoiceCard } from './invoice-card.js'
import { Said, Scenario, Step } from './scenario.js'

const SECTORS = ['entreprise', 'école', 'clinique', 'salle de sport', 'association']

type Directory = ReturnType<typeof directoryState>

export const DirectoryPage = () => {
  const calls = useRun()
  const { pending, run } = calls
  const [sector, setSector] = useStored('directory.sector')
  const [invoiceId, setInvoiceId] = useStored('directory.invoice')
  const [recipient, setRecipient] = useState('p-42')
  const [data, setData] = useState<Directory>({ organizations: [], people: [] })
  useEffect(() => {
    const load = async () => setData(await read<Directory>('/app/directory'))
    load()
    addEventListener(CHANGED, load)
    return () => removeEventListener(CHANGED, load)
  }, [])
  const everyone = [
    ...data.organizations.map(({ id, name, sector: kind }) => ({ id, label: `${name} (${kind})` })),
    ...data.people.map(({ firstName, id, lastName }) => ({
      id,
      label: `${firstName} ${lastName}`,
    })),
  ]
  return (
    <>
      <h1>Annuaire</h1>
      <p>
        Le plugin <code>directory</code> : Billing ne recopie pas vos clients. Il vous demande, au
        moment voulu, le nom et l’e-mail derrière une référence.
      </p>
      <Scenario
        admin="clients"
        code={`directory({
  patient: { kind: 'user', label: { fr: 'Patient' }, get, search },
  company: { kind: 'organization', label: { fr: 'Organisation' }, get, search },
})`}
        story="Vous lancez votre service : des gens et des organisations arrivent."
        title="Remplir l’annuaire"
      >
        <ol className="steps">
          <Step what="Ajoutez des personnes. Rien n’est effacé.">
            <button disabled={pending} onClick={() => run(() => act('addPeople'))} type="button">
              Ajouter 3 personnes
            </button>
          </Step>
          <Step what="Ajoutez une organisation du métier de votre choix.">
            <label>
              Métier{' '}
              <select onChange={(event) => setSector(event.target.value)} value={sector}>
                {SECTORS.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            <button
              disabled={pending}
              onClick={() => run(() => act('addOrganizations', { sector: sector || 'entreprise' }))}
              type="button"
            >
              Ajouter une organisation
            </button>
          </Step>
        </ol>
        <p className="muted">
          {data.people.length} personne(s), {data.organizations.length} organisation(s).
        </p>
      </Scenario>
      <Scenario
        admin="factures"
        code={`await billing.invoicing.issue({
  recipient: { ref: { type: 'company', id } }, // le nom vient de directory
  lines,
  idempotencyKey,
})`}
        story="Vous facturez quelqu’un en ne donnant que sa référence."
        title="Facturer depuis l’annuaire"
      >
        <label>
          Qui facturer{' '}
          <select onChange={(event) => setRecipient(event.target.value)} value={recipient}>
            {everyone.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={pending}
          onClick={() =>
            run(async () => {
              const done = await act('billTo', { recipient })
              setInvoiceId(done.invoiceId ?? '')
              return done
            })
          }
          type="button"
        >
          Facturer 25 000
        </button>
        {invoiceId ? <InvoiceCard invoiceId={invoiceId} {...calls} /> : null}
        <Said said={calls.said} />
      </Scenario>
    </>
  )
}
