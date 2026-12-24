import { BillingError } from '@2nm-studio/better-billing'
import { useState, useTransition } from 'react'
import { billing } from './billing.js'

const PAGE = 20
const patient = { details: { name: 'Awa Ndiaye' }, ref: { id: 'p-42', type: 'patient' } }
const stay = {
  discount: { rateBp: 500 },
  lines: [
    {
      description: 'Chambre, nuit',
      discount: { rateBp: 1000 },
      quantity: 2,
      unitAmountMinor: 15_000,
    },
    { description: 'Analyses', quantity: 1, unitAmountMinor: 10_000 },
  ],
  recipient: patient,
}

const money = (amount: number, currency: string) => `${amount.toLocaleString('fr')} ${currency}`

const STATUS = {
  cancelled: 'annulé',
  converted: 'converti',
  discarded: 'abandonné',
  draft: 'brouillon',
  open: 'à payer',
  replaced: 'remplacée',
  settled: 'soldée',
  void: 'annulée',
}

const read = async () => ({
  invoices: await billing.invoicing.list({ limit: PAGE }),
  owed: await billing.invoicing.receivables({ limit: PAGE }),
  quotes: await billing.invoicing.listQuotes({ limit: PAGE }),
})

type Data = Awaited<ReturnType<typeof read>>

/** Un appel, puis les listes relues : le refus métier s'affiche tel quel. */
const useCalls = () => {
  const [data, setData] = useState<Data>({ invoices: [], owed: [], quotes: [] })
  const [message, setMessage] = useState<{ failed: boolean; text: string }>()
  const [pending, start] = useTransition()
  const run = (call: () => Promise<string>) => {
    start(async () => {
      try {
        setMessage({ failed: false, text: await call() })
      } catch (error) {
        if (!(error instanceof BillingError)) {
          throw error
        }
        setMessage({ failed: true, text: `${error.code} : ${error.message}` })
      }
      setData(await read())
    })
  }
  return { data, message, pending, run }
}

type Calls = ReturnType<typeof useCalls>

const key = () => crypto.randomUUID()

const Invoices = ({ data, pending, run }: Calls) =>
  data.invoices.length === 0 ? (
    <p className="result muted">Aucune facture.</p>
  ) : (
    <div className="events">
      <table>
        <thead>
          <tr>
            <th scope="col">numéro</th>
            <th scope="col">état</th>
            <th scope="col">total</th>
            <th scope="col">reste dû</th>
            <th scope="col">corriger</th>
          </tr>
        </thead>
        <tbody>
          {data.invoices.map(({ currency, dueMinor, invoiceId, number, status, totalMinor }) => (
            <tr key={invoiceId}>
              <td>{number}</td>
              <td>{STATUS[status]}</td>
              <td>{money(totalMinor, currency)}</td>
              <td>{money(dueMinor, currency)}</td>
              <td>
                <button
                  aria-label={`Avoir de 10 000 sur ${number}`}
                  disabled={pending || !(status === 'open' || status === 'settled')}
                  onClick={() =>
                    run(async () => {
                      const note = await billing.invoicing.issueCreditNote({
                        idempotencyKey: key(),
                        invoiceId,
                        lines: [{ description: 'Geste', quantity: 1, unitAmountMinor: 10_000 }],
                        reason: 'Geste commercial',
                      })
                      return `Avoir ${note.number} : ${money(note.totalMinor, note.currency)}.`
                    })
                  }
                  type="button"
                >
                  Avoir
                </button>
                <button
                  aria-label={`Annuler ${number}`}
                  disabled={pending || status !== 'open'}
                  onClick={() =>
                    run(async () => {
                      await billing.invoicing.void({ invoiceId })
                      return `${number} annulée.`
                    })
                  }
                  type="button"
                >
                  Annuler
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

const Quotes = ({ data, pending, run }: Calls) =>
  data.quotes.length === 0 ? (
    <p className="result muted">Aucun devis.</p>
  ) : (
    <div className="events">
      <table>
        <thead>
          <tr>
            <th scope="col">numéro</th>
            <th scope="col">état</th>
            <th scope="col">total</th>
            <th scope="col">convertir</th>
          </tr>
        </thead>
        <tbody>
          {data.quotes.map(({ currency, number, quoteId, status, totalMinor }) => (
            <tr key={quoteId}>
              <td>{number}</td>
              <td>{STATUS[status]}</td>
              <td>{money(totalMinor, currency)}</td>
              <td>
                <button
                  aria-label={`Facturer ${number}`}
                  disabled={pending || status !== 'open'}
                  onClick={() =>
                    run(async () => {
                      const invoice = await billing.invoicing.convertQuote({
                        idempotencyKey: key(),
                        quoteId,
                      })
                      return `${number} devient ${invoice.number}.`
                    })
                  }
                  type="button"
                >
                  Facturer
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

export const InvoicingPage = () => {
  const calls = useCalls()
  const { data, message, pending, run } = calls

  return (
    <>
      <h1>Factures</h1>
      <p>
        Le plugin officiel <code>invoicing</code> : deux nuits à 15 000 avec 10 % de réduction, des
        analyses à 10 000, 5 % sur la facture, TVA 19,25 %. Total attendu : 41 917 XAF.
      </p>
      <section aria-labelledby="issue-title">
        <h2 id="issue-title">Émettre et proposer</h2>
        <button
          disabled={pending}
          onClick={() =>
            run(async () => {
              const invoice = await billing.invoicing.issue({ ...stay, idempotencyKey: key() })
              return `${invoice.number} émise : ${money(invoice.totalMinor, invoice.currency)}, dont TVA ${money(invoice.taxMinor, invoice.currency)}.`
            })
          }
          type="button"
        >
          Émettre la facture du séjour
        </button>
        <button
          disabled={pending}
          onClick={() =>
            run(async () => {
              const quote = await billing.invoicing.issueQuote({ ...stay, idempotencyKey: key() })
              return `${quote.number} proposé : ${money(quote.totalMinor, quote.currency)}.`
            })
          }
          type="button"
        >
          Proposer un devis
        </button>
        {message ? (
          <output className={message.failed ? 'result result-error' : 'result'}>
            {message.text}
          </output>
        ) : (
          <output className="result muted">Pas encore appelé.</output>
        )}
      </section>
      <section aria-labelledby="invoices-title">
        <h2 id="invoices-title">Factures</h2>
        <Invoices {...calls} />
      </section>
      <section aria-labelledby="quotes-title">
        <h2 id="quotes-title">Devis</h2>
        <Quotes {...calls} />
      </section>
      <section aria-labelledby="owed-title">
        <h2 id="owed-title">Qui doit combien</h2>
        {data.owed.length === 0 ? (
          <p className="result muted">Personne ne doit rien.</p>
        ) : (
          <ul>
            {data.owed.map(({ currency, dueMinor, invoices, recipient }) => (
              <li key={`${recipient.id}-${currency}`}>
                {recipient.type} {recipient.id} : {money(dueMinor, currency)} ({invoices} facture
                {invoices > 1 ? 's' : ''})
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
