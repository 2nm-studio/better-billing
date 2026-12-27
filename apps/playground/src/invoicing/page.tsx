import { BillingError } from '@2nm-studio/better-billing'
import type { DocumentKind } from '@2nm-studio/better-billing/invoicing'
import { useState, useTransition } from 'react'
import { advanceClock, clock } from '../composition/clock.js'
import { billing, outbox } from './billing.js'

const PAGE = 20
const patient = {
  details: { emails: [{ address: 'awa@example.com' }], name: 'Awa Ndiaye' },
  ref: { id: 'p-42', type: 'patient' },
}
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

const DAY = 86_400_000
/** À payer dans dix jours : les trois rappels sont encore à venir. */
// Le rappel part à 09:00 UTC, 3 jours avant : à 9 jours, une semaine le dépasse à toute heure.
const dueIn9Days = () => new Date(clock().getTime() + 9 * DAY).toISOString().slice(0, 10)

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
  refunds: await billing.invoicing.listRefunds({ limit: PAGE }),
  settlements: await billing.invoicing.listSettlements({ limit: PAGE }),
  // La plus récente d'abord.
  sent: outbox.toReversed(),
})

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

/** Le PDF arrive en base64 : le navigateur l'enregistre sous son nom. */
const download = async (type: DocumentKind, id: string) => {
  const file = await billing.invoicing.getDocument({ id, type })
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

/** Rendre en espèces ce qui reste sur une facture (trop-perçu) ou sur un acompte. */
const refundOf = async (
  source: { invoiceId: string } | { settlementId: string },
  amountMinor: number,
  currency: string,
) => {
  const refund = await billing.invoicing.recordRefund({
    amountMinor,
    currency,
    idempotencyKey: key(),
    method: 'cash',
    reason: 'invoiceId' in source ? 'Trop-perçu' : 'Acompte non utilisé',
    source,
  })
  return `Pièce de caisse ${refund.number} : ${money(amountMinor, currency)} rendus.`
}

interface Note {
  readonly id: string
  readonly number: string
  readonly type: 'credit-note' | 'debit-note'
}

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
            <th scope="col">corriger</th>
          </tr>
        </thead>
        <tbody>
          {data.invoices.map((invoice) => {
            const { currency, dueMinor, invoiceId, number, overpaidMinor, status } = invoice
            const issued = status === 'open' || status === 'settled'
            return (
              <tr key={invoiceId}>
                <td>{number}</td>
                <td>{STATUS[status]}</td>
                <td>{money(invoice.totalMinor, currency)}</td>
                <td>
                  {money(dueMinor, currency)}
                  {overpaidMinor > 0 ? `, trop-perçu ${money(overpaidMinor, currency)}` : ''}
                </td>
                <td>
                  <button
                    aria-label={`Payer 20 000 sur ${number}`}
                    disabled={pending || status !== 'open'}
                    onClick={() =>
                      run(async () => {
                        const { paymentId } = await billing.payments.manual.record({
                          amountMinor: 20_000,
                          currency,
                          payer: patient.ref,
                          target: { id: invoiceId, type: 'invoice' },
                        })
                        const receipt = await billing.invoicing.settlementOfPayment({ paymentId })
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
                        const note = await billing.invoicing.issueCreditNote({
                          idempotencyKey: key(),
                          invoiceId,
                          lines: [{ description: 'Geste', quantity: 1, unitAmountMinor: 10_000 }],
                          reason: 'Geste commercial',
                        })
                        noted({ id: note.adjustmentId, number: note.number, type: 'credit-note' })
                        return `Avoir ${note.number} : ${money(note.totalMinor, note.currency)}.`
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
                        const note = await billing.invoicing.issueDebitNote({
                          idempotencyKey: key(),
                          invoiceId,
                          lines: [
                            { description: 'Supplément', quantity: 1, unitAmountMinor: 5000 },
                          ],
                          reason: 'Prestation ajoutée',
                        })
                        noted({ id: note.adjustmentId, number: note.number, type: 'debit-note' })
                        return `Note de débit ${note.number} : ${money(note.totalMinor, note.currency)}.`
                      })
                    }
                    type="button"
                  >
                    Débit
                  </button>
                  <button
                    aria-label={`Annuler ${number} et libérer son argent`}
                    disabled={pending || !issued}
                    onClick={() =>
                      run(async () => {
                        await billing.invoicing.void({ invoiceId, releaseMoney: true })
                        return `${number} annulée : l'argent reçu est de nouveau disponible.`
                      })
                    }
                    type="button"
                  >
                    Annuler
                  </button>
                  <button
                    aria-label={`Rembourser le trop-perçu de ${number}`}
                    disabled={pending || overpaidMinor === 0}
                    onClick={() =>
                      run(async () => await refundOf({ invoiceId }, overpaidMinor, currency))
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
        <button
          disabled={pending}
          onClick={() =>
            run(async () => {
              const invoice = await billing.invoicing.issue({
                ...stay,
                dueOn: dueIn9Days(),
                idempotencyKey: key(),
              })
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
        <button
          disabled={pending}
          onClick={() =>
            run(async () => {
              const { paymentId } = await billing.payments.manual.record({
                amountMinor: 20_000,
                currency: 'XAF',
                payer: patient.ref,
                target: { id: key(), type: 'advance' },
              })
              const receipt = await billing.invoicing.recordAdvance({
                amountMinor: 20_000,
                currency: 'XAF',
                idempotencyKey: key(),
                paymentId,
                recipient: patient.ref,
              })
              return `Acompte ${receipt.number} reçu : il paiera la prochaine facture émise.`
            })
          }
          type="button"
        >
          Recevoir un acompte de 20 000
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
                      calls.run(
                        async () =>
                          await refundOf(
                            { settlementId: receipt.settlementId },
                            receipt.availableMinor,
                            receipt.currency,
                          ),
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
        <button
          disabled={pending}
          onClick={() =>
            run(async () => {
              advanceClock(7 * DAY)
              await billing.$runTask('workflows.advance')
              return 'Une semaine plus tard : les rappels dus sont partis.'
            })
          }
          type="button"
        >
          Avancer d'une semaine
        </button>
        {data.sent.length === 0 ? (
          <p className="result muted">Aucun e-mail.</p>
        ) : (
          <ul>
            {data.sent.map(({ attachments, content, key: sentKey, to }) => (
              <li key={sentKey}>
                {content.subject}, à {to}
                {attachments?.[0] ? ` (${attachments[0].name})` : ''}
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
