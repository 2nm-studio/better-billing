import { BillingClientError } from '@2nm-studio/better-billing/client'
import type { DocumentKind } from '@2nm-studio/better-billing/invoicing'
import React, { useEffect, useState, useTransition } from 'react'
import type { Done } from '../factures/client.js'
import { act, billingClient, read as get, Refused } from '../factures/client.js'
import type { Sent } from '../server/billing.js'

const PAGE = 20

type Note = NonNullable<Done['note']>

const PAYER = { id: 'p-42', type: 'patient' }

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

const read = async () => {
  const [invoices, owed, quotes, refunds, settlements, state] = await Promise.all([
    billingClient.invoicing.list({ limit: PAGE }),
    billingClient.invoicing.receivables({ limit: PAGE }),
    billingClient.invoicing.listQuotes({ limit: PAGE }),
    billingClient.invoicing.listRefunds({ limit: PAGE }),
    billingClient.invoicing.listSettlements({ limit: PAGE }),
    get<{ sent: Sent[] }>('/app/state'),
  ])
  return { invoices, owed, quotes, refunds, sent: state.sent, settlements }
}

type Data = Awaited<ReturnType<typeof read>>

/** Un appel, puis les listes relues : le refus métier s'affiche tel quel. */
const useCalls = () => {
  const [data, setData] = useState<Data>({
    invoices: [],
    owed: [],
    quotes: [],
    refunds: [],
    sent: [],
    settlements: [],
  })
  const [message, setMessage] = useState<{ failed: boolean; text: string; url?: string }>()
  const [pending, start] = useTransition()
  const run = (call: () => Promise<Done | string>) => {
    start(async () => {
      try {
        const done = await call()
        const said = typeof done === 'string' ? { message: done } : done
        setMessage({ failed: false, text: said.message, ...(said.url && { url: said.url }) })
      } catch (error) {
        if (!(error instanceof Refused || error instanceof BillingClientError)) {
          throw error
        }
        setMessage({ failed: true, text: error.message })
      }
      setData(await read())
    })
  }
  useEffect(() => {
    start(async () => {
      setData(await read())
    })
  }, [])
  return { data, message, pending, run }
}

type Calls = ReturnType<typeof useCalls>

/** Le PDF arrive en base64 : le navigateur l'enregistre sous son nom. */
const download = async (type: DocumentKind, id: string) => {
  const file = await billingClient.invoicing.getDocument({ id, type })
  if (file.status !== 'ready') {
    return 'Le PDF n’est pas encore prêt.'
  }
  const link = document.createElement('a')
  link.href = `data:${file.contentType};base64,${file.base64}`
  link.download = file.fileName ?? 'document.pdf'
  link.click()
  return `${file.fileName} téléchargé (version ${file.version}).`
}

const Pdf = ({
  id,
  name,
  type,
  pending,
  run,
}: Pick<Calls, 'pending' | 'run'> & {
  id: string
  name: string
  type: DocumentKind
}) => (
  <button
    aria-label={`Télécharger ${name} en PDF`}
    disabled={pending}
    onClick={() => run(async () => await download(type, id))}
    type="button"
  >
    PDF
  </button>
)

const Invoices = ({ data, pending, run, noted }: Calls & { noted: (note: Note) => void }) =>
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
          </tr>
        </thead>
        <tbody>
          {data.invoices.map((invoice) => {
            const { currency, dueMinor, invoiceId, number, overpaidMinor, status } = invoice
            const issued = status === 'open' || status === 'settled'
            return (
              <React.Fragment key={invoiceId}>
                <tr className="with-actions">
                  <td>{number}</td>
                  <td>{STATUS[status]}</td>
                  <td>{money(invoice.totalMinor, currency)}</td>
                  <td>
                    {money(dueMinor, currency)}
                    {overpaidMinor > 0 ? `, trop-perçu ${money(overpaidMinor, currency)}` : ''}
                  </td>
                </tr>
                <tr>
                  <td className="row-actions" colSpan={4}>
                    <button
                      aria-label={`Lien de paiement de ${number}`}
                      disabled={pending || status !== 'open'}
                      onClick={() => run(() => act('link', { invoiceId }))}
                      type="button"
                    >
                      Lien de paiement
                    </button>
                    <button
                      aria-label={`Payer 20 000 sur ${number}`}
                      disabled={pending || status !== 'open'}
                      onClick={() =>
                        run(async () => {
                          const { paymentId } = await billingClient.payments.manual.record({
                            amountMinor: 20_000,
                            currency,
                            payer: PAYER,
                            target: { id: invoiceId, type: 'invoice' },
                          })
                          const receipt = await billingClient.invoicing.settlementOfPayment({
                            paymentId,
                          })
                          return `Reçu ${receipt?.number ?? 'en préparation'} : ${money(20_000, currency)}.`
                        })
                      }
                      type="button"
                    >
                      Payer
                    </button>
                    <button
                      aria-label={`Avoir de 10 000 sur ${number}`}
                      disabled={pending || !issued}
                      onClick={() =>
                        run(async () => {
                          const done = await act('creditNote', { invoiceId })
                          if (done.note) {
                            noted(done.note)
                          }
                          return done
                        })
                      }
                      type="button"
                    >
                      Avoir
                    </button>
                    <button
                      aria-label={`Note de débit de 5 000 sur ${number}`}
                      disabled={pending || !issued}
                      onClick={() =>
                        run(async () => {
                          const done = await act('debitNote', { invoiceId })
                          if (done.note) {
                            noted(done.note)
                          }
                          return done
                        })
                      }
                      type="button"
                    >
                      Débit
                    </button>
                    <button
                      aria-label={`Annuler ${number} et libérer son argent`}
                      disabled={pending || !issued}
                      onClick={() => run(() => act('void', { invoiceId, number: number ?? '' }))}
                      type="button"
                    >
                      Annuler
                    </button>
                    <button
                      aria-label={`Rembourser le trop-perçu de ${number}`}
                      disabled={pending || overpaidMinor === 0}
                      onClick={() =>
                        run(() =>
                          act('refund', { amountMinor: overpaidMinor, currency, invoiceId }),
                        )
                      }
                      type="button"
                    >
                      Rembourser
                    </button>
                    <Pdf
                      id={invoiceId}
                      name={number ?? invoiceId}
                      pending={pending}
                      run={run}
                      type="invoice"
                    />
                  </td>
                </tr>
              </React.Fragment>
            )
          })}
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
                  onClick={() => run(() => act('convert', { number: number ?? '', quoteId }))}
                  type="button"
                >
                  Facturer
                </button>
                <Pdf
                  id={quoteId}
                  name={number ?? quoteId}
                  pending={pending}
                  run={run}
                  type="quote"
                />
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
  // Les corrections de cette visite : la facture ne les liste pas.
  const [notes, setNotes] = useState<Note[]>([])
  const noted = (note: Note) => setNotes((known) => [note, ...known])

  return (
    <>
      <h1>Factures</h1>
      <p>
        Le plugin officiel <code>invoicing</code> : deux nuits à 15 000 avec 10 % de réduction, des
        analyses à 10 000, 5 % sur la facture, TVA 19,25 %. Total attendu : 41 917 XAF.
      </p>
      <section aria-labelledby="issue-title">
        <h2 id="issue-title">Émettre et proposer</h2>
        <button disabled={pending} onClick={() => run(() => act('issue'))} type="button">
          Émettre la facture du séjour
        </button>
        <button disabled={pending} onClick={() => run(() => act('quote'))} type="button">
          Proposer un devis
        </button>
        <button disabled={pending} onClick={() => run(() => act('advance'))} type="button">
          Recevoir un acompte de 20 000
        </button>
        {message ? (
          <output className={message.failed ? 'result result-error' : 'result'}>
            {message.text}{' '}
            {message.url ? (
              <a href={message.url} rel="noreferrer" target="_blank">
                Ouvrir la page de paiement (nouvel onglet)
              </a>
            ) : null}
          </output>
        ) : (
          <output className="result muted">Pas encore appelé.</output>
        )}
      </section>
      <section aria-labelledby="invoices-title">
        <h2 id="invoices-title">Factures</h2>
        <Invoices {...calls} noted={noted} />
        {notes.length === 0 ? null : (
          <ul>
            {notes.map(({ id, number, type }) => (
              <li key={id}>
                {type === 'credit-note' ? 'Avoir' : 'Note de débit'} {number}{' '}
                <Pdf id={id} name={number} pending={pending} run={run} type={type} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="receipts-title">
        <h2 id="receipts-title">Argent reçu</h2>
        {data.settlements.length === 0 ? (
          <p className="result muted">Rien de reçu.</p>
        ) : (
          <ul>
            {data.settlements.map((receipt) => (
              <li key={receipt.settlementId}>
                {receipt.number ?? 'Sans reçu'} : {money(receipt.amountMinor, receipt.currency)},
                disponible {money(receipt.availableMinor, receipt.currency)}{' '}
                {receipt.number ? (
                  <Pdf
                    id={receipt.settlementId}
                    name={receipt.number}
                    pending={calls.pending}
                    run={calls.run}
                    type="receipt"
                  />
                ) : null}
                {receipt.availableMinor > 0 ? (
                  <button
                    aria-label={`Rembourser l'argent disponible de ${receipt.number ?? receipt.settlementId}`}
                    disabled={calls.pending}
                    onClick={() =>
                      calls.run(() =>
                        act('refund', {
                          amountMinor: receipt.availableMinor,
                          currency: receipt.currency,
                          settlementId: receipt.settlementId,
                        }),
                      )
                    }
                    type="button"
                  >
                    Rembourser
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="sent-title">
        <h2 id="sent-title">E-mails partis</h2>
        <p>
          La facture et le reçu partent avec leur PDF. Sans paiement, un rappel part 3 jours avant
          l'échéance, puis 1 et 7 jours après.
        </p>
        <button disabled={pending} onClick={() => run(() => act('week'))} type="button">
          Avancer d’une semaine
        </button>
        <button disabled={pending} onClick={() => run(() => act('phone'))} type="button">
          Valider le paiement Notch Pay sur le téléphone
        </button>
        {data.sent.length === 0 ? (
          <p className="result muted">Aucun e-mail.</p>
        ) : (
          <ul>
            {data.sent.map(({ attachment, key: sentKey, subject, to }) => (
              <li key={sentKey}>
                {subject}, à {to}
                {attachment ? ` (${attachment})` : ''}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="refunds-title">
        <h2 id="refunds-title">Remboursements</h2>
        {data.refunds.length === 0 ? (
          <p className="result muted">Aucun remboursement.</p>
        ) : (
          <ul>
            {data.refunds.map(({ amountMinor, currency, number, reason, refundId }) => (
              <li key={refundId}>
                {number} : {money(amountMinor, currency)}, {reason}{' '}
                <Pdf id={refundId} name={number} pending={pending} run={run} type="refund" />
              </li>
            ))}
          </ul>
        )}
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
