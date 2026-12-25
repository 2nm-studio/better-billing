/** La page de paiement : ce qui est dû, comment payer, ce qui est payé. */
import { useEffect, useState, useTransition } from 'react'
import type { SessionView } from '../contract/index.js'
import type { CheckoutClient, DocumentFile, DocumentRef } from './client.js'
import { day, money } from './format.js'
import { Options } from './options.js'
import { STYLES } from './styles.js'

/** Tant qu'une personne vérifie, la page redemande. */
const REFRESH_MS = 5000

const HEADLINES: Record<SessionView['state'], string> = {
  cancelled: 'Ce lien a été annulé.',
  expired: 'Ce lien a expiré.',
  open: 'À payer',
  paid: 'Tout est payé. Merci.',
  partially_paid: 'Reste à payer',
  processing: 'Paiement en cours de vérification.',
}

const save = ({ base64, contentType, fileName }: DocumentFile) => {
  const link = document.createElement('a')
  link.href = `data:${contentType};base64,${base64}`
  link.download = fileName ?? 'document.pdf'
  link.click()
}

interface Documents {
  readonly open: (ref: DocumentRef) => void
  readonly regenerate: (ref: DocumentRef) => void
}

const DocumentRow = ({
  actions,
  reference,
  title,
}: {
  readonly actions: Documents
  readonly reference: DocumentRef
  readonly title: string
}) => (
  <li className="bb-row">
    <span>{title}</span>
    <span>
      <button className="bb-link" onClick={() => actions.open(reference)} type="button">
        Télécharger
      </button>{' '}
      <button className="bb-link" onClick={() => actions.regenerate(reference)} type="button">
        Régénérer
      </button>
    </span>
  </li>
)

const History = ({
  actions,
  view,
}: {
  readonly actions: Documents
  readonly view: SessionView
}) => (
  <>
    {view.invoice ? (
      <section>
        <h2>Facture</h2>
        <ul>
          <DocumentRow
            actions={actions}
            reference={{ id: view.invoice.invoiceId, type: 'invoice' }}
            title={`${view.invoice.number} · ${money(view.invoice.totalMinor, view.currency)}`}
          />
        </ul>
      </section>
    ) : null}
    {view.payments.length === 0 ? null : (
      <section>
        <h2>Vos paiements</h2>
        <ul>
          {view.payments.map(({ amountMinor, paymentId, receipt, status }) => {
            const paid = money(amountMinor, view.currency)
            if (receipt) {
              return (
                <DocumentRow
                  actions={actions}
                  key={paymentId}
                  reference={{ id: receipt.settlementId, type: 'receipt' }}
                  title={`${paid} · reçu ${receipt.number ?? ''}`}
                />
              )
            }
            const note = view.invoice ? 'reçu en préparation' : 'reçu'
            return (
              <li className="bb-row" key={paymentId}>
                <span>{paid}</span>
                <span className="bb-muted">
                  {status === 'processing' ? 'en vérification' : note}
                </span>
              </li>
            )
          })}
        </ul>
      </section>
    )}
  </>
)

const useCheckout = (client: CheckoutClient) => {
  const [view, setView] = useState<SessionView>()
  const [failure, setFailure] = useState<string>()
  const [pending, start] = useTransition()
  const run = (call: () => Promise<unknown>) => {
    start(async () => {
      try {
        await call()
        setFailure(undefined)
        setView(await client.get())
      } catch (error) {
        setFailure(error instanceof Error ? error.message : String(error))
      }
    })
  }
  useEffect(() => {
    client.get().then(setView, (error: Error) => setFailure(error.message))
  }, [client])
  useEffect(() => {
    if (view?.state !== 'processing') {
      return
    }
    const timer = setInterval(() => {
      client.get().then(setView, (error: Error) => setFailure(error.message))
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [client, view?.state])
  return { failure, pending, run, view }
}

export interface CheckoutPageProps {
  /** Gardez le même d'un rendu à l'autre : la page relit quand il change. */
  readonly client: CheckoutClient
  /** Le logo de qui encaisse. */
  readonly logo?: string | undefined
  /** Qui encaisse, affiché en tête. */
  readonly merchant: string
}

export const CheckoutPage = ({ client, logo, merchant }: CheckoutPageProps) => {
  const { failure, pending, run, view } = useCheckout(client)
  const actions: Documents = {
    open: (ref) => run(async () => save(await client.document(ref))),
    regenerate: (ref) => run(async () => await client.regenerate(ref)),
  }
  const payable = view?.state === 'open' || view?.state === 'partially_paid'
  return (
    <div className="bb-pay">
      <style href="bb-checkout" precedence="default">
        {STYLES}
      </style>
      <header className="bb-merchant">
        {logo ? <img alt="" height="40" src={logo} width="40" /> : null}
        <h2>{merchant}</h2>
      </header>
      {failure ? (
        <p className="bb-error" role="alert">
          {failure}
        </p>
      ) : null}
      {view ? (
        <>
          <p aria-live="polite">{HEADLINES[view.state]}</p>
          {view.state === 'paid' ? null : (
            <p className="bb-due">{money(view.dueMinor, view.currency)}</p>
          )}
          {payable ? <p className="bb-muted">Lien valable jusqu'au {day(view.expiresAt)}</p> : null}
          {payable ? (
            <Options
              key={view.paidMinor}
              onPay={(chosen) =>
                run(async () => {
                  const { redirectUrl } = await client.pay(chosen)
                  if (redirectUrl) {
                    window.location.assign(redirectUrl)
                  }
                })
              }
              pending={pending}
              view={view}
            />
          ) : null}
          <History actions={actions} view={view} />
          {view.returnUrl ? (
            <p>
              <a href={view.returnUrl}>Retour</a>
            </p>
          ) : null}
        </>
      ) : (
        <p className="bb-muted">Chargement…</p>
      )}
    </div>
  )
}
