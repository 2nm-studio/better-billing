import {
  AccessError,
  BillingError,
  DatabaseError,
  ValidationError,
} from '@2nm-studio/better-billing'
import { useActionState, useState } from 'react'
import { confirmOnPhone } from '../invoicing/notchpay-demo.js'
import { advanceClock, clock } from './clock.js'
import type { Billing } from './compose.js'
import { listenerState, recordedEvents } from './database.js'
import { chased, outages, reminded } from './plugins.js'

type Result = { readonly failed: boolean; readonly text: string } | undefined

const paid = { id: '' }

const attempt = async (call: () => Promise<string>): Promise<Result> => {
  try {
    return { failed: false, text: await call() }
  } catch (error) {
    if (error instanceof AccessError) {
      return { failed: true, text: `${error.message} — la raison est dans la console.` }
    }
    if (error instanceof DatabaseError || error instanceof BillingError) {
      return { failed: true, text: error.message }
    }
    if (error instanceof ValidationError) {
      const reasons = error.issues.map((issue) => issue.message).join(' ')
      return { failed: true, text: `${error.message} — ${reasons}` }
    }
    throw error
  }
}

const outcomeClass = (result: Result) => {
  if (!result) {
    return 'result muted'
  }
  return result.failed ? 'result result-error' : 'result'
}

const Outcome = ({ result }: { readonly result: Result }) => (
  <output className={outcomeClass(result)}>{result ? result.text : 'Pas encore appelé.'}</output>
)

export const AddNote = ({ billing }: { readonly billing: Billing }) => {
  const [result, submit, pending] = useActionState(
    async (_previous: Result, data: FormData) =>
      await attempt(async () => {
        const style = data.get('style') === 'shout' ? 'shout' : 'plain'
        return await billing.notes.add({ style, text: String(data.get('text') ?? '') })
      }),
    undefined,
  )

  return (
    <section aria-labelledby="add-title">
      <h2 id="add-title">Appeler une fonction typée</h2>
      <p>
        Les styles <code>plain</code> et <code>shout</code> remplissent un emplacement du plugin.
        Une entrée vide est refusée avant le traitement.
      </p>
      <pre>
        <code>await billing.notes.add({'{ text, style }'})</code>
      </pre>
      <form action={submit}>
        <label>
          Texte de la note
          <input autoComplete="off" name="text" type="text" />
        </label>
        <label>
          Style
          <select name="style">
            <option value="plain">plain</option>
            <option value="shout">shout</option>
          </select>
        </label>
        <button disabled={pending} type="submit">
          Ajouter
        </button>
      </form>
      <Outcome result={result} />
    </section>
  )
}

export const Summary = ({ billing }: { readonly billing: Billing }) => {
  const [result, submit, pending] = useActionState(
    async () => await attempt(async () => await billing.digest.summary({})),
    undefined,
  )

  return (
    <section aria-labelledby="summary-title">
      <h2 id="summary-title">Un plugin en appelle un autre</h2>
      <p>
        <code>digest</code> n'importe qu'une pièce de <code>notes</code> et ne peut appeler qu'elle.
      </p>
      <pre>
        <code>const all = await ctx.use(listNotes)({'{}'})</code>
      </pre>
      <form action={submit}>
        <button disabled={pending} type="submit">
          Résumer
        </button>
      </form>
      <Outcome result={result} />
    </section>
  )
}

const euros = (cents: number) =>
  (cents / 100).toLocaleString('fr', { currency: 'EUR', style: 'currency' })

export const Debts = ({ billing }: { readonly billing: Billing }) => {
  const [created, billMonth, writing] = useActionState(
    async () => await billing.debts.billMonth({}),
    0,
  )
  const [totals, read, reading] = useActionState(
    async () => await billing.debts.whoOwes({}),
    undefined,
  )

  return (
    <section aria-labelledby="debts-title">
      <h2 id="debts-title">Qui me doit combien ?</h2>
      <p>
        <code>ctx.db</code> écrit les factures du mois d'un coup, mais ne sait pas additionner par
        client. Le plugin <code>debts</code> le demande à son repository, écrit ici pour Drizzle.
      </p>
      <pre>
        <code>
          await tx.createMany(debtLines, month){'\n'}await ctx.repository.openByClient({'{}'})
        </code>
      </pre>
      <form>
        <button disabled={writing} formAction={billMonth} type="submit">
          Facturer le mois
        </button>
        <button disabled={reading} formAction={read} type="submit">
          Voir les sommes dues
        </button>
      </form>
      <output className={created ? 'result' : 'result muted'}>
        {created ? `${created} factures créées en une fois.` : 'Rien encore facturé.'}
      </output>
      {totals && totals.length > 0 ? (
        <div className="events">
          <table>
            <thead>
              <tr>
                <th scope="col">client</th>
                <th scope="col">reste dû</th>
              </tr>
            </thead>
            <tbody>
              {totals.map(({ client, total }) => (
                <tr key={client}>
                  <td>{client}</td>
                  <td>{euros(total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="result muted">
          {totals ? 'Personne ne doit rien.' : 'Sommes pas encore lues.'}
        </p>
      )}
    </section>
  )
}

const ASKED = { dueOn: '2027-01-15', issuedAt: '2026-12-23T11:30:00+02:00' }
const RENEWALS = [
  { asked: ASKED, label: 'Renouveler' },
  { asked: { ...ASKED, dueOn: '2027-02-30' }, label: 'Échéance au 30 février' },
  { asked: { ...ASKED, issuedAt: '2026-12-23T11:30:00' }, label: 'Heure sans fuseau' },
]

export const Renewal = ({ billing }: { readonly billing: Billing }) => {
  const [result, submit, pending] = useActionState(
    async (_previous: Result, data: FormData) =>
      await attempt(async () => {
        const chosen = RENEWALS[Number(data.get('case'))]
        const row = await billing.renewals.renew(chosen?.asked ?? ASKED)
        return JSON.stringify(row, null, 2)
      }),
    undefined,
  )

  return (
    <section aria-labelledby="renewal-title">
      <h2 id="renewal-title">Instant, jour, grand montant, document, référence</h2>
      <p>
        Le plugin <code>renewals</code> écrit une ligne avec un champ de chaque type. L'instant est
        donné à l'heure d'Athènes et relu en UTC ; une valeur que la colonne ne garderait pas est
        refusée, et rien n'est écrit.
      </p>
      <pre>
        <code>
          issuedAt: '{ASKED.issuedAt}', dueOn: '{ASKED.dueOn}'
        </code>
      </pre>
      <form action={submit}>
        {RENEWALS.map(({ label }, index) => (
          <button disabled={pending} key={label} name="case" type="submit" value={index}>
            {label}
          </button>
        ))}
      </form>
      {result && !result.failed ? (
        <pre>
          <code>{result.text}</code>
        </pre>
      ) : (
        <Outcome result={result} />
      )}
    </section>
  )
}

const PAGE = 2
const SORTS = ['reference', 'client', 'amount'] as const
const SORT_LABELS = { amount: 'montant', client: 'client', reference: 'référence' }
const STATUS_LABELS = { open: 'due', paid: 'payée' }

interface Asked {
  readonly offset: number
  readonly search: string
  readonly sortBy: (typeof SORTS)[number]
  readonly sortDirection: 'asc' | 'desc'
  readonly status: '' | 'open' | 'paid'
}

const FIRST: Asked = {
  offset: 0,
  search: '',
  sortBy: 'reference',
  sortDirection: 'asc',
  status: '',
}

/** Où l'on est dans la liste. */
const summaryOf = (found: Awaited<ReturnType<Billing['debts']['list']>> | undefined) => {
  if (!found) {
    return 'Pas encore cherché. Facturez d’abord le mois, ci-dessus.'
  }
  if (found.invoices.length === 0) {
    return 'Aucune facture ne correspond.'
  }
  const last = found.offset + found.invoices.length
  return `Factures ${found.offset + 1} à ${last}, sur ${found.total}.`
}

export const Invoices = ({ billing }: { readonly billing: Billing }) => {
  const [asked, setAsked] = useState(FIRST)
  const [found, setFound] = useState<Awaited<ReturnType<Billing['debts']['list']>>>()

  const show = async (next: Asked) => {
    setAsked(next)
    const { status, ...rest } = next
    setFound(await billing.debts.list({ ...rest, limit: PAGE, ...(status && { status }) }))
  }
  // Changer un filtre ou le tri revient à la première page.
  const change = (part: Partial<Asked>) => setAsked({ ...asked, ...part, offset: 0 })

  return (
    <section aria-labelledby="invoices-title">
      <h2 id="invoices-title">Les factures, page par page</h2>
      <p>
        Filtrer, chercher dans deux champs, trier et paginer ne demandent pas de repository :{' '}
        <code>ctx.db.list</code> suffit, et <code>ctx.db.count</code> donne le total avec les mêmes
        conditions.
      </p>
      <pre>
        <code>{'{ status, OR: [{ client: { contains } }, { reference: { contains } }] }'}</code>
      </pre>
      <form
        onSubmit={async (event) => {
          event.preventDefault()
          await show({ ...asked, offset: 0 })
        }}
      >
        <label>
          Client ou référence
          <input
            onChange={(event) => change({ search: event.target.value })}
            type="text"
            value={asked.search}
          />
        </label>
        <label>
          Statut
          <select
            onChange={(event) => change({ status: event.target.value as Asked['status'] })}
            value={asked.status}
          >
            <option value="">toutes</option>
            <option value="open">dues</option>
            <option value="paid">payées</option>
          </select>
        </label>
        <label>
          Trier par
          <select
            onChange={(event) => change({ sortBy: event.target.value as Asked['sortBy'] })}
            value={asked.sortBy}
          >
            {SORTS.map((sort) => (
              <option key={sort} value={sort}>
                {SORT_LABELS[sort]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sens
          <select
            onChange={(event) =>
              change({ sortDirection: event.target.value as Asked['sortDirection'] })
            }
            value={asked.sortDirection}
          >
            <option value="asc">croissant</option>
            <option value="desc">décroissant</option>
          </select>
        </label>
        <button type="submit">Chercher</button>
      </form>
      {found && found.invoices.length > 0 ? (
        <div className="events">
          <table>
            <thead>
              <tr>
                <th scope="col">référence</th>
                <th scope="col">client</th>
                <th scope="col">montant</th>
                <th scope="col">statut</th>
              </tr>
            </thead>
            <tbody>
              {found.invoices.map((invoice) => (
                <tr key={invoice.id}>
                  <td>{invoice.reference}</td>
                  <td>{invoice.client}</td>
                  <td>{euros(invoice.amount)}</td>
                  <td>{STATUS_LABELS[invoice.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <output className="result muted">{summaryOf(found)}</output>
      {found && found.total > PAGE ? (
        <form className="pager">
          <button
            disabled={found.offset === 0}
            onClick={async () => await show({ ...asked, offset: found.offset - PAGE })}
            type="button"
          >
            Page précédente
          </button>
          <button
            disabled={found.offset + PAGE >= found.total}
            onClick={async () => await show({ ...asked, offset: found.offset + PAGE })}
            type="button"
          >
            Page suivante
          </button>
        </form>
      ) : null}
    </section>
  )
}

const CALLERS = [
  { label: 'Votre serveur', value: 'server' },
  { label: 'Awa, destinataire', value: 'awa' },
  { label: 'Bruno, autre client', value: 'bruno' },
  { label: 'Claire, comptable', value: 'claire' },
]

const callOn = async (billing: Billing, caller: string, action: string): Promise<string> => {
  const api = caller === 'server' ? billing : billing.$as({ id: caller, type: 'user' })
  if (action === 'issue') {
    await api.bills.issue({})
    return "La facture d'Awa est émise."
  }
  // La facture existe toujours avant l'appel : c'est votre serveur qui l'émet.
  const billId = await billing.bills.issue({})
  if (action === 'void') {
    return `Facture d'Awa : ${await api.bills.void({ billId })}.`
  }
  if (action === 'missing') {
    return `Facture inconnue : ${await api.bills.get({ billId: 'inv-999' })}.`
  }
  return `Facture d'Awa : ${await api.bills.get({ billId })}.`
}

export const Access = ({ billing }: { readonly billing: Billing }) => {
  const [caller, setCaller] = useState('bruno')
  const [result, submit, pending] = useActionState(
    async (_previous: Result, data: FormData) =>
      await attempt(async () => await callOn(billing, caller, String(data.get('action')))),
    undefined,
  )

  return (
    <section aria-labelledby="access-title">
      <h2 id="access-title">Qui a le droit</h2>
      <p>
        Le plugin <code>bills</code> dit à qui est la facture, l'application décide, et le cœur
        refuse par défaut. Votre serveur passe sans vérification ; <code>$as</code> vérifie.
      </p>
      <pre>
        <code>await billing.$as(awa).bills.get({'{ billId }'})</code>
      </pre>
      <fieldset>
        <legend>Qui appelle</legend>
        {CALLERS.map(({ label, value }) => (
          <label className="switch" key={value}>
            <input
              checked={caller === value}
              name="caller"
              onChange={() => setCaller(value)}
              type="radio"
            />
            {label}
          </label>
        ))}
      </fieldset>
      <form action={submit}>
        <button disabled={pending} name="action" type="submit" value="get">
          Lire sa facture
        </button>
        <button disabled={pending} name="action" type="submit" value="missing">
          Lire inv-999
        </button>
        <button disabled={pending} name="action" type="submit" value="void">
          Annuler la facture
        </button>
        <button disabled={pending} name="action" type="submit" value="issue">
          Émettre
        </button>
      </form>
      <Outcome result={result} />
    </section>
  )
}

const SENDERS = [
  { label: 'Awa, destinataire', value: 'awa' },
  { label: 'Bruno, autre client', value: 'bruno' },
  { label: 'Claire, comptable', value: 'claire' },
  { label: 'Personne', value: '' },
]

const exchange = async (billing: Billing, sender: string, method: string): Promise<Result> => {
  // La facture existe toujours avant la requête : c'est votre serveur qui l'émet.
  const billId = await billing.bills.issue({})
  const path = `/api/billing/bills/${method === 'POST' ? 'issue' : billId}`
  const request = new Request(new URL(path, globalThis.location.origin), { method })
  const response = await billing.$handler(request, {
    caller: sender ? { id: sender, type: 'user' } : null,
  })
  return {
    failed: !response.ok,
    text: `${method} ${path}\n${response.status} ${await response.text()}`,
  }
}

export const Http = ({ billing }: { readonly billing: Billing }) => {
  const [result, submit, pending] = useActionState(
    async (_previous: Result, data: FormData) =>
      await exchange(billing, String(data.get('sender')), String(data.get('method'))),
    undefined,
  )

  return (
    <section aria-labelledby="http-title">
      <h2 id="http-title">Par HTTP</h2>
      <p>
        Une seule fonction reçoit la requête web. Votre middleware dit qui envoie ; ici, la liste le
        fait à sa place. <code>issue</code> n'est pas ouverte : elle n'a pas d'adresse.
      </p>
      <pre>
        <code>await billing.$handler(request, {'{ caller }'})</code>
      </pre>
      <form action={submit}>
        <label>
          Qui envoie
          <select name="sender">
            {SENDERS.map(({ label, value }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button disabled={pending} name="method" type="submit" value="GET">
          Envoyer GET
        </button>
        <button disabled={pending} name="method" type="submit" value="DELETE">
          Envoyer DELETE
        </button>
        <button disabled={pending} name="method" type="submit" value="POST">
          Envoyer POST issue
        </button>
      </form>
      <Outcome result={result} />
    </section>
  )
}

export const EventLog = () => {
  const [events, submit, pending] = useActionState(recordedEvents, [])

  return (
    <section aria-labelledby="events-title">
      <h2 id="events-title">Les événements enregistrés</h2>
      <p>
        Chaque note ajoutée publie <code>NoteAdded</code>. Une entrée refusée n'enregistre rien.
        L'application lit sa table, numérotée dans l'ordre des publications.
      </p>
      <pre>
        <code>await tx.publish(NoteAdded, {'{ text: note }'})</code>
      </pre>
      <form action={submit}>
        <button disabled={pending} type="submit">
          Lire la table
        </button>
      </form>
      {events.length === 0 ? (
        <p className="result muted">Aucun événement lu.</p>
      ) : (
        <div className="events">
          <table>
            <thead>
              <tr>
                <th scope="col">position</th>
                <th scope="col">type</th>
                <th scope="col">source</th>
                <th scope="col">auteur</th>
                <th scope="col">data</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td>{event.position}</td>
                  <td>{event.type}</td>
                  <td>{event.source}</td>
                  <td>{event.authId ?? '—'}</td>
                  <td>{event.data}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

const HOUR = 3_600_000

export const Listener = ({ billing }: { readonly billing: Billing }) => {
  const [time, setTime] = useState(clock)
  const [broken, setBroken] = useState(() => outages.has('digest'))
  const [state, submit, pending] = useActionState(async () => {
    const report = await billing.$processEvents()
    return { ...(await listenerState()), report }
  }, undefined)

  return (
    <section aria-labelledby="listener-title">
      <h2 id="listener-title">Un plugin écoute</h2>
      <p>
        <code>digest</code> traite chaque <code>NoteAdded</code> dès la fin de l'ajout. En panne,
        l'ajout réussit quand même : l'événement est mis de côté, puis réessayé après 10 secondes de
        l'horloge de l'application.
      </p>
      <label className="switch">
        <input
          checked={broken}
          onChange={(event) => {
            if (event.target.checked) {
              outages.add('digest')
            } else {
              outages.delete('digest')
            }
            setBroken(event.target.checked)
          }}
          type="checkbox"
        />
        Mettre l'écouteur en panne
      </label>
      <form action={submit}>
        <button disabled={pending} type="submit">
          Traiter et voir
        </button>
        <button
          onClick={() => {
            advanceClock(HOUR)
            setTime(clock())
          }}
          type="button"
        >
          Avancer l'horloge d'une heure
        </button>
      </form>
      <p className="muted">Heure de l'application : {time.toLocaleTimeString('fr')}</p>
      {state ? (
        <output className="result">
          Traités à l'instant : {state.report.processed}. Écrits par <code>digest</code> :{' '}
          {state.written.length === 0 ? 'rien' : state.written.map(({ note }) => note).join(' · ')}.
        </output>
      ) : (
        <p className="result muted">Rien encore lu.</p>
      )}
      {state && state.failures.length > 0 ? (
        <div className="events">
          <table>
            <thead>
              <tr>
                <th scope="col">position</th>
                <th scope="col">essais</th>
                <th scope="col">erreur</th>
                <th scope="col">prochain essai</th>
              </tr>
            </thead>
            <tbody>
              {state.failures.map((failure) => (
                <tr key={failure.id}>
                  <td>{failure.position}</td>
                  <td>{failure.attempts}</td>
                  <td>{failure.error}</td>
                  <td>{new Date(failure.retryAt).toLocaleTimeString('fr')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  )
}

const DUE = {
  amountMinor: 30_000,
  currency: 'XAF',
  payer: { id: 'bruno', type: 'user' },
  target: { id: 'inv_42', type: 'invoice' },
}

type Payment = NonNullable<Awaited<ReturnType<Billing['payments']['get']>>>

/** Le dernier paiement de la facture, avec ses tentatives. */
const latest = async (billing: Billing): Promise<Payment | null> => {
  const [found] = await billing.payments.list({ limit: 1, target: DUE.target })
  return found ? await billing.payments.get({ paymentId: found.id }) : null
}

const settle = async (billing: Billing, data: FormData): Promise<string> => {
  const move = data.get('move')
  const reference = String(data.get('reference') ?? '')
  if (move === 'instructions') {
    const shown = await billing.payments.manual.instructions(DUE)
    return shown?.value ?? 'Aucune instruction.'
  }
  if (move === 'declare') {
    await billing.payments.manual.declare({ ...DUE, reference })
    return `Référence ${reference} déclarée.`
  }
  if (move === 'record') {
    await billing.payments.manual.record(DUE)
    return 'Règlement au guichet enregistré.'
  }
  const open = (await latest(billing))?.attempts.at(-1)
  const attemptId = open?.id ?? 'aucune'
  if (move === 'confirm') {
    await billing.payments.manual.confirm({ attemptId })
    return 'Awa a validé.'
  }
  await billing.payments.manual.reject({ attemptId, note: 'argent introuvable' })
  return 'Awa a rejeté : argent introuvable.'
}

export const ManualSettlement = ({ billing }: { readonly billing: Billing }) => {
  const [state, submit, pending] = useActionState(
    async (_previous: { result: Result; payment: Payment | null }, data: FormData) => ({
      result: await attempt(async () => await settle(billing, data)),
      payment: await latest(billing),
    }),
    { result: undefined, payment: null },
  )

  return (
    <section aria-labelledby="manual-title">
      <h2 id="manual-title">Déclarer, puis valider</h2>
      <p>
        Une seule tentative à la fois par facture. Après un rejet, une nouvelle référence rejoint le
        même paiement, et chaque essai reste dans l'historique.
      </p>
      <pre>
        <code>
          await billing.payments.manual.declare(
          {'{ target, payer, amountMinor, currency, reference }'}){'\n'}await
          billing.payments.manual.confirm({'{ attemptId }'})
        </code>
      </pre>
      <form action={submit}>
        <label>
          Référence de l'envoi
          <input autoComplete="off" defaultValue="MP241224.1532" name="reference" type="text" />
        </label>
        <button disabled={pending} name="move" type="submit" value="declare">
          Déclarer (Bruno)
        </button>
        <button disabled={pending} name="move" type="submit" value="confirm">
          Valider (Awa)
        </button>
        <button disabled={pending} name="move" type="submit" value="reject">
          Rejeter (Awa)
        </button>
        <button disabled={pending} name="move" type="submit" value="record">
          Encaisser au guichet
        </button>
        <button disabled={pending} name="move" type="submit" value="instructions">
          Voir les instructions
        </button>
      </form>
      <Outcome result={state.result} />
      {state.payment ? (
        <table>
          <caption>
            Paiement {state.payment.status} · {state.payment.amountMinor} {state.payment.currency}
          </caption>
          <thead>
            <tr>
              <th scope="col">Référence</th>
              <th scope="col">État</th>
              <th scope="col">Catégorie</th>
              <th scope="col">Historique</th>
            </tr>
          </thead>
          <tbody>
            {state.payment.attempts.map((tried) => (
              <tr key={tried.id}>
                <td>{tried.reference ?? '—'}</td>
                <td>{tried.providerStatus}</td>
                <td>{tried.status}</td>
                <td>{tried.history.map(({ toStatus }) => toStatus).join(' → ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  )
}

export const ScheduledTasks = ({ billing }: { readonly billing: Billing }) => {
  const [result, submit, pending] = useActionState(
    async (_previous: Result, data: FormData) =>
      await attempt(async () => {
        const report = await billing.$runTask(String(data.get('task')))
        if (report.outcome === 'failed') {
          return report.message
        }
        return chased.at(-1) ?? 'Tâche exécutée.'
      }),
    undefined,
  )

  return (
    <section aria-labelledby="tasks-title">
      <h2 id="tasks-title">Les tâches planifiées</h2>
      <p>
        Le plugin déclare, l'application branche un moteur qui tient l'horloge. Ici pas d'horloge :
        vous déclenchez la tâche vous-même.
      </p>
      <pre>
        <code>await billing.$runTask('bills.chaseOpen')</code>
      </pre>
      <ul>
        {billing.$tasks.map(({ cron, name, timeZone }) => (
          <li key={name}>
            <code>{name}</code> : <code>{cron}</code>, {timeZone}
          </li>
        ))}
      </ul>
      <form action={submit}>
        <input name="task" type="hidden" value="bills.chaseOpen" />
        <button disabled={pending} type="submit">
          Lancer la relance
        </button>
      </form>
      <Outcome result={result} />
    </section>
  )
}

/** Démarre ou arrête le suivi de la facture d'Awa, puis dit où il en est. */
const followUp = async (billing: Billing, action: string): Promise<string> => {
  const billId = await billing.bills.issue({})
  if (action === 'void') {
    if ((await billing.bills.void({ billId })) !== 'annulée') {
      return 'La facture était déjà annulée : aucun nouvel événement.'
    }
  } else if (action === 'stop') {
    await billing.workflows.stop({ key: billId, workflow: 'bill-follow-up' })
  } else {
    await billing.workflows.start({ input: { billId }, key: billId, workflow: 'bill-follow-up' })
  }
  const run = await billing.workflows.getRun({ key: billId, workflow: 'bill-follow-up' })
  if (!run) {
    return 'Aucun parcours.'
  }
  const steps = run.steps.map(({ status, step }) => `${step} : ${status}`).join(', ')
  return `Parcours ${run.status}. ${steps}. Envoyées : ${reminded.length}.`
}

export const Workflows = ({ billing }: { readonly billing: Billing }) => {
  const [result, submit, pending] = useActionState(
    async (_previous: Result, data: FormData) =>
      await attempt(async () => await followUp(billing, String(data.get('action')))),
    undefined,
  )

  return (
    <section aria-labelledby="workflows-title">
      <h2 id="workflows-title">Les workflows</h2>
      <p>
        Trois relances à des dates différentes. La première part tout de suite ; annuler la facture
        arrête le reste.
      </p>
      <pre>
        <code>await billing.workflows.start(billFollowUp.prepare({'{ key, input }'}))</code>
      </pre>
      <form action={submit}>
        <button disabled={pending} name="action" type="submit" value="start">
          Démarrer le suivi
        </button>
        <button disabled={pending} name="action" type="submit" value="void">
          Annuler la facture
        </button>
        <button disabled={pending} name="action" type="submit" value="stop">
          Arrêter le suivi
        </button>
      </form>
      <Outcome result={result} />
    </section>
  )
}

/** Le prestataire en ligne : la demande part, le téléphone confirme, la tâche vérifie. */
export const NotchPaySettlement = ({ billing }: { readonly billing: Billing }) => {
  const [result, submit, pending] = useActionState(
    async (_previous: Result, data: FormData) =>
      await attempt(async () => {
        if (data.get('move') === 'start') {
          const { paymentId } = await billing.payments.startAttempt({
            amountMinor: 15_000,
            currency: 'XAF',
            fields: { phone: '+237670000000' },
            method: 'orange_money_cm',
            payer: { id: 'bruno', type: 'user' },
            provider: 'notchpay',
            target: { id: `inv_${crypto.randomUUID().slice(0, 8)}`, type: 'invoice' },
          })
          paid.id = paymentId
        } else {
          confirmOnPhone()
          await billing.$runTask('payments.verify')
        }
        const payment = await billing.payments.get({ paymentId: paid.id })
        return payment ? `Paiement ${payment.status}` : "Lancez d'abord une demande."
      }),
    undefined,
  )

  return (
    <section aria-labelledby="notchpay-title">
      <h2 id="notchpay-title">En ligne, par Notch Pay</h2>
      <p>
        Le vrai prestataire avec un réseau simulé : aucun appel ne sort, aucun argent ne circule.
      </p>
      <pre>
        <code>
          await billing.payments.startAttempt({"{ provider: 'notchpay', method, fields, … }"})
        </code>
      </pre>
      <form action={submit}>
        <button disabled={pending} name="move" type="submit" value="start">
          Demander 15 000 XAF (Bruno)
        </button>
        <button disabled={pending} name="move" type="submit" value="confirm">
          Confirmer sur le téléphone
        </button>
      </form>
      <Outcome result={result} />
    </section>
  )
}
