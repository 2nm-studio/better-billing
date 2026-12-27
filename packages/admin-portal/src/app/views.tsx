/** Les écrans : ils reçoivent des données prêtes et ne connaissent aucune fonction de Billing. */
import type { ComponentType, ReactNode } from 'react'
import { createContext, useContext, useEffect, useState } from 'react'
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router'
import type {
  ChartId,
  CustomerRowData,
  InvoiceRowData,
  ListData,
  Listed,
  ListId,
  OverviewData,
  PaymentRowData,
  SectionId,
} from '../data.js'
import { day, money, statusLabel } from './format.js'

export const SECTIONS: Readonly<Record<SectionId, { label: string; path: string }>> = {
  audit: { label: 'Journal', path: '/audit' },
  calls: { label: 'Appels reçus', path: '/calls' },
  dispatches: { label: 'Envois', path: '/dispatches' },
  runs: { label: 'Automatisations', path: '/runs' },
  customers: { label: 'Clients', path: '/customers' },
  invoices: { label: 'Factures', path: '/invoices' },
  overview: { label: "Vue d'ensemble", path: '/' },
  payments: { label: 'Paiements', path: '/payments' },
  products: { label: 'Catalogue', path: '/products' },
  quotes: { label: 'Devis', path: '/quotes' },
  subscriptions: { label: 'Abonnements', path: '/subscriptions' },
}

const AMOUNTS: ReadonlySet<string> = new Set(['Montant', 'Total', 'Reste dû'])

const Table = ({
  children,
  columns,
  empty,
  rows,
  title,
}: {
  readonly children: ReactNode
  readonly columns: readonly string[]
  readonly empty: string
  readonly rows: number
  readonly title: string
}) => (
  <section>
    <h1>{title}</h1>
    {rows === 0 ? (
      <p className="bb-empty">{empty}</p>
    ) : (
      <div className="bb-scroll">
        <table>
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  className={AMOUNTS.has(column) ? 'bb-amount' : undefined}
                  key={column}
                  scope="col"
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    )}
  </section>
)

const Status = ({ status }: { readonly status: string }) => (
  <span className="bb-status" data-status={status}>
    {statusLabel(status)}
  </span>
)

const Decision = ({ row }: { readonly row: PaymentRowData }) => {
  const busy = useNavigation().state !== 'idle'
  return row.checking ? (
    <Form className="bb-actions" method="post">
      <input name="attemptId" type="hidden" value={row.checking.attemptId} />
      <input name="provider" type="hidden" value={row.checking.provider} />
      <button className="bb-primary" disabled={busy} name="decision" type="submit" value="confirm">
        Confirmer
      </button>
      <button disabled={busy} name="decision" type="submit" value="reject">
        Refuser
      </button>
    </Form>
  ) : null
}

export const Payments = () => {
  const { rows } = useLoaderData<Listed<PaymentRowData>>()
  const answer = useActionData<{ readonly refused?: string }>()
  return (
    <>
      {answer?.refused ? (
        <p className="bb-error" role="alert">
          Décision refusée ({answer.refused}). Rechargez la page pour voir l'état actuel.
        </p>
      ) : null}
      <Table
        columns={['Payeur', 'Date', 'Montant', 'État', 'Action']}
        empty="Aucun paiement pour l'instant."
        rows={rows.length}
        title="Paiements"
      >
        {rows.map((row) => (
          <tr key={row.id}>
            <td data-label="Payeur">{row.payer}</td>
            <td data-label="Date">{day(row.createdAt)}</td>
            <td className="bb-amount" data-label="Montant">
              {money(row.amountMinor, row.currency)}
            </td>
            <td data-label="État">
              <Status status={row.status} />
            </td>
            <td data-label="Action">
              <Decision row={row} />
            </td>
          </tr>
        ))}
      </Table>
    </>
  )
}

/** Deux gestes : une annulation ne se rattrape pas. */
const Cancel = ({ row }: { readonly row: InvoiceRowData }) => {
  const busy = useNavigation().state !== 'idle'
  return row.cancellable ? (
    <details className="bb-actions">
      <summary>Annuler la facture</summary>
      <Form method="post">
        <input name="invoiceId" type="hidden" value={row.id} />
        <button disabled={busy} type="submit">
          Confirmer l'annulation
        </button>
      </Form>
    </details>
  ) : null
}

export const Invoices = () => {
  const { rows } = useLoaderData<Listed<InvoiceRowData>>()
  const answer = useActionData<{ readonly refused?: string }>()
  return (
    <>
      {answer?.refused ? (
        <p className="bb-error" role="alert">
          Annulation refusée ({answer.refused}).
        </p>
      ) : null}
      <Table
        columns={['Numéro', 'Client', 'Total', 'Reste dû', 'État']}
        empty="Aucune facture pour l'instant."
        rows={rows.length}
        title="Factures"
      >
        {rows.map((row) => (
          <tr key={row.id}>
            <td data-label="Numéro">{row.number ?? 'Brouillon'}</td>
            <td data-label="Client">{row.recipient}</td>
            <td className="bb-amount" data-label="Total">
              {money(row.totalMinor, row.currency)}
            </td>
            <td className="bb-amount" data-label="Reste dû">
              {money(row.dueMinor, row.currency)}
            </td>
            <td data-label="État">
              <Status status={row.status} />
              <Cancel row={row} />
            </td>
          </tr>
        ))}
      </Table>
    </>
  )
}

export const Customers = () => {
  const { rows } = useLoaderData<Listed<CustomerRowData>>()
  return (
    <Table
      columns={['Nom', 'E-mail', 'Type']}
      empty="Aucun client à montrer. Déclarez `search` sur vos sources de l'annuaire."
      rows={rows.length}
      title="Clients"
    >
      {rows.map((row) => (
        <tr key={`${row.type}/${row.id}`}>
          <td data-label="Nom">{row.name}</td>
          <td data-label="E-mail">{row.email ?? '—'}</td>
          <td data-label="Type">{row.type}</td>
        </tr>
      ))}
    </Table>
  )
}

/** Fourni par le navigateur : le serveur ne charge pas les graphiques. */
export const DashboardContext = createContext<ComponentType<{
  readonly charts: readonly ChartId[]
}> | null>(null)

const Charts = ({ charts }: { readonly charts: readonly ChartId[] }) => {
  const Dashboard = useContext(DashboardContext)
  // Après la reprise seulement : le premier rendu doit être celui du serveur.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  return (
    <div data-charts={charts.join(' ')}>
      {Dashboard && mounted ? <Dashboard charts={charts} /> : null}
    </div>
  )
}

export const LISTS: Readonly<Record<ListId, { columns: readonly string[]; empty: string }>> = {
  audit: { columns: ['Le', 'Par', 'Opération', 'Résultat'], empty: 'Journal vide.' },
  dispatches: { columns: ['Événement', 'Essais', 'État'], empty: 'Aucun envoi.' },
  runs: { columns: ['Automatisation', 'Clé', 'Créée le', 'État'], empty: 'Aucune exécution.' },
  calls: { columns: ['Adresse', 'Reçu le', 'Essais', 'État'], empty: 'Aucun appel reçu.' },
  products: { columns: ['Nom', 'Clé', 'Genre', 'État'], empty: 'Aucun produit.' },
  quotes: { columns: ['Numéro', 'Client', 'Total', 'État'], empty: 'Aucun devis.' },
  subscriptions: {
    columns: ['Abonné', 'Quantité', "Payé jusqu'au", 'État'],
    empty: 'Aucun abonnement.',
  },
}

export const List = ({ id }: { readonly id: ListId }) => {
  const { rows } = useLoaderData<ListData>()
  const { columns, empty } = LISTS[id]
  return (
    <Table columns={columns} empty={empty} key={id} rows={rows.length} title={SECTIONS[id].label}>
      {rows.map((row) => (
        <tr key={row.id}>
          {columns.map((column, index) => (
            <td
              className={AMOUNTS.has(column) ? 'bb-amount' : undefined}
              data-label={column}
              key={column}
            >
              {row.cells[index]}
            </td>
          ))}
        </tr>
      ))}
    </Table>
  )
}

export const Overview = () => {
  const { charts, counts } = useLoaderData<OverviewData>()
  return (
    <section>
      <h1>Vue d'ensemble</h1>
      {counts.length === 0 ? (
        <p className="bb-empty">Rien n'attend votre décision.</p>
      ) : (
        <ul className="bb-todo">
          {counts.map(({ section, waiting }) => (
            <li key={section}>
              <strong>{waiting}</strong> à traiter dans {SECTIONS[section].label.toLowerCase()}
            </li>
          ))}
        </ul>
      )}
      <Charts charts={charts} />
    </section>
  )
}
