/** La page de paiement : ce qui est dû, comment payer, ce qui est payé. */

import { useEffect, useState, useTransition } from 'react'
import type { SessionView } from '../contract/index.js'
import type { CheckoutClient, DocumentFile, DocumentRef } from './client.js'
import { day, money } from './format.js'
import { Icon, PATHS } from './icons.js'
import { messageOf } from './messages.js'
import { Options } from './options.js'
import { Status } from './status.js'
import { STYLES } from './styles.js'
import { themeOf } from './theme.js'

/** Tant qu'une personne vérifie, la page redemande. */
const REFRESH_MS = 5000

const HEADLINES: Record<SessionView['state'], string> = {
  cancelled: 'Montant dû',
  expired: 'Montant dû',
  open: 'À payer',
  paid: 'Réglé',
  partially_paid: 'Reste à payer',
  processing: 'Montant dû',
}

const save = ({ base64, contentType, fileName }: DocumentFile) => {
  const link = document.createElement('a')
  link.href = `data:${contentType};base64,${base64}`
  link.download = fileName ?? 'document.pdf'
  link.click()
}

interface Documents {
  /** Après un échec, la page propose de refaire le document. */
  readonly failed: boolean
  readonly open: (ref: DocumentRef) => void
  readonly regenerate: (ref: DocumentRef) => void
}

const DocumentRow = ({
  actions,
  detail,
  reference,
  title,
}: {
  readonly actions: Documents
  readonly detail: string
  readonly reference: DocumentRef
  readonly title: string
}) => (
  <li className="bb-row bb-doc">
    <Icon path={PATHS.file} />
    <span>
      {title}
      <small>{detail}</small>
    </span>
    <span className="bb-tools">
      {actions.failed ? (
        <button
          aria-label={`Régénérer ${title}`}
          className="bb-tool"
          onClick={() => actions.regenerate(reference)}
          title="Régénérer"
          type="button"
        >
          <Icon path={PATHS.redo} />
        </button>
      ) : null}
      <button
        aria-label={`Télécharger ${title}`}
        className="bb-tool"
        onClick={() => actions.open(reference)}
        title="Télécharger"
        type="button"
      >
        <Icon path={PATHS.download} />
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
      <ul>
        <DocumentRow
          actions={actions}
          detail={money(view.invoice.totalMinor, view.currency)}
          reference={{ id: view.invoice.invoiceId, type: 'invoice' }}
          title={`Facture ${view.invoice.number}`}
        />
      </ul>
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
                  detail={paid}
                  key={paymentId}
                  reference={{ id: receipt.settlementId, type: 'receipt' }}
                  title={`Reçu ${receipt.number ?? ''}`}
                />
              )
            }
            const note = view.invoice ? 'reçu en préparation' : 'reçu'
            return (
              <li className="bb-row" key={paymentId}>
                <span>
                  {paid}
                  <small>{status === 'processing' ? 'en vérification' : note}</small>
                </span>
              </li>
            )
          })}
        </ul>
      </section>
    )}
  </>
)

/** Ce qu'on peut payer maintenant ; tout le dû quand tout est en vérification. */
const headlineAmount = ({ currency, dueMinor, payableMinor }: SessionView) =>
  money(payableMinor || dueMinor, currency)

/** Ce qui explique que la somme à payer soit plus petite que la facture. */
const Already = ({ view }: { readonly view: SessionView }) => (
  <>
    {view.paidMinor > 0 && view.state !== 'paid' ? (
      <small className="bb-note">
        <Icon path={PATHS.check} />
        Déjà payé : {money(view.paidMinor, view.currency)}
      </small>
    ) : null}
    {view.pendingMinor > 0 && view.payableMinor > 0 ? (
      <small className="bb-note">
        <Icon path={PATHS.clock} />
        En vérification : {money(view.pendingMinor, view.currency)}
      </small>
    ) : null}
  </>
)

/** Ce qui est dû, de quelle facture, et jusqu'à quand payer. */
const Summary = ({ view }: { readonly view: SessionView }) => (
  <>
    <p aria-live="polite" className="bb-headline">
      {HEADLINES[view.state]}
      {view.invoice ? <span className="bb-ref">Facture {view.invoice.number}</span> : null}
    </p>
    {view.state === 'paid' ? null : <p className="bb-due">{headlineAmount(view)}</p>}
    <Already view={view} />
    {view.state === 'open' || view.state === 'partially_paid' ? (
      <small className="bb-note">
        <Icon path={PATHS.clock} />
        Lien valable jusqu'au {day(view.expiresAt)}
      </small>
    ) : null}
  </>
)

const Back = ({ to }: { readonly to: string | null | undefined }) =>
  to ? (
    <a className="bb-back" href={to}>
      <Icon path={PATHS.back} />
      Retour
    </a>
  ) : null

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
        setFailure(messageOf(error))
      }
    })
  }
  useEffect(() => {
    client.get().then(setView, (error: unknown) => setFailure(messageOf(error)))
  }, [client])
  useEffect(() => {
    if (!view?.pendingMinor) {
      return
    }
    const timer = setInterval(() => {
      client.get().then(setView, (error: unknown) => setFailure(messageOf(error)))
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [client, view?.pendingMinor])
  return { failure, pending, run, view }
}

export interface CheckoutPageProps {
  /** Gardez le même d'un rendu à l'autre : la page relit quand il change. */
  readonly client: CheckoutClient
  /** Remplace le logo de la marque déclarée dans `checkoutPortal()`. */
  readonly logo?: string | undefined
  /** Remplace le nom de la marque déclarée dans `checkoutPortal()`. */
  readonly merchant?: string | undefined
}

export const CheckoutPage = ({ client, logo, merchant }: CheckoutPageProps) => {
  const { failure, pending, run, view } = useCheckout(client)
  const actions: Documents = {
    failed: Boolean(failure),
    open: (ref) => run(async () => save(await client.document(ref))),
    regenerate: (ref) => run(async () => await client.regenerate(ref)),
  }
  const payable = view?.state === 'open' || view?.state === 'partially_paid'
  const name = merchant ?? view?.brand?.name ?? ''
  const image = logo ?? view?.brand?.logo
  return (
    <div className="bb-pay" style={view?.brand ? themeOf(view.brand) : undefined}>
      <style href="bb-checkout" precedence="default">
        {STYLES}
      </style>
      <div className="bb-card">
        <div className="bb-summary">
          {image || name ? (
            <header className="bb-merchant">
              {image ? <img alt="" height="40" src={image} width="40" /> : null}
              <h1>{name}</h1>
            </header>
          ) : null}
          {view ? (
            <>
              <Summary view={view} />
              <History actions={actions} view={view} />
            </>
          ) : (
            <p>Chargement…</p>
          )}
        </div>
        <div className="bb-pane">
          {failure ? (
            <p className="bb-error" role="alert">
              {failure}
            </p>
          ) : null}
          {view && payable ? (
            <Options
              key={view.payableMinor}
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
          {view && view.state !== 'open' && view.state !== 'partially_paid' ? (
            <Status merchant={name} state={view.state} view={view} />
          ) : null}
          <Back to={view?.returnUrl} />
        </div>
      </div>
    </div>
  )
}
