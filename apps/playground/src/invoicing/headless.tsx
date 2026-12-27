// Headless : l'application dessine son écran et parle à Billing avec le jeton.

import { createBillingClient } from '@2nm-studio/better-billing/client'
import type { SubmitEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { billing } from './billing.js'

/** Les mêmes requêtes qu'un navigateur enverrait ; ici le serveur est dans la page. */
const remote = createBillingClient<typeof billing>({
  api: {
    'checkout.get': { method: 'GET', path: '/api/billing/checkout/get' },
    'checkout.pay': { method: 'POST', path: '/api/billing/checkout/pay' },
  },
  fetch: async (url, init) => await billing.$handler(new Request(url, init), { caller: null }),
  publicUrl: location.origin,
})

const read = async (sessionId: string, token: string) =>
  await remote.checkout.get({ sessionId }, { token })

type View = Awaited<ReturnType<typeof read>>

interface Session {
  readonly sessionId: string
  readonly token: string
  readonly view: View
}

const amountOf = (minor: number, currency: string) =>
  new Intl.NumberFormat('fr-FR', { currency, style: 'currency' }).format(minor)

/** Les trois temps d'un virement, dans la même fenêtre. */
const Transfer = ({
  onConfirm,
  onDeclare,
  view,
}: {
  readonly onConfirm: () => Promise<void>
  readonly onDeclare: (event: SubmitEvent<HTMLFormElement>) => Promise<void>
  readonly view: View
}) => {
  if (view.state === 'processing') {
    return (
      <>
        <output>
          <h3>Vérification en cours</h3>
          <p>La clinique doit retrouver le virement sur son compte.</p>
        </output>
        <button onClick={onConfirm} type="button">
          Confirmer le paiement (côté clinique)
        </button>
      </>
    )
  }
  const transfer = view.options.find(({ method }) => method.startsWith('bank_transfer'))
  if (view.dueMinor > 0 && transfer) {
    return (
      <>
        <h3>À payer : {amountOf(view.dueMinor, view.currency)}</h3>
        <p>{transfer.instructions?.value}</p>
        <form onSubmit={onDeclare}>
          <label>
            Référence donnée par votre banque
            <input name="reference" placeholder="Exemple : VIR-2026-0142" required type="text" />
          </label>
          <button type="submit">J'ai fait le virement</button>
        </form>
      </>
    )
  }
  return (
    <output className="received">
      <h3>Paiement reçu</h3>
      <p>La facture est réglée. Merci.</p>
    </output>
  )
}

export const HeadlessDemo = ({
  create,
}: {
  readonly create: () => Promise<{ readonly sessionId: string; readonly token: string }>
}) => {
  const [session, setSession] = useState<Session>()
  const [shown, setShown] = useState(false)
  const attempt = useRef('')
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (shown) {
      dialog.current?.showModal()
    } else {
      dialog.current?.close()
    }
  }, [shown])
  const refresh = async ({ sessionId, token }: { sessionId: string; token: string }) => {
    setSession({ sessionId, token, view: await read(sessionId, token) })
  }
  const open = async () => {
    await refresh(await create())
    setShown(true)
  }
  const declare = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!session) {
      return
    }
    const transfer = session.view.options.find(({ method }) => method.startsWith('bank_transfer'))
    if (!transfer) {
      return
    }
    const { sessionId, token, view } = session
    const reference = String(new FormData(event.currentTarget).get('reference'))
    const paid = await remote.checkout.pay(
      {
        amountMinor: view.dueMinor,
        fields: { reference },
        method: transfer.method,
        provider: transfer.provider,
        sessionId,
      },
      { token },
    )
    attempt.current = paid.attemptId
    await refresh(session)
  }
  const confirm = async () => {
    if (!session) {
      return
    }
    await billing.payments.manual.confirm({ attemptId: attempt.current })
    await refresh(session)
  }
  return (
    <section>
      <h2>Payer depuis votre propre écran</h2>
      <p>
        Votre application peut se passer de la page de Billing et dessiner la sienne (« headless »).
        Ici, Awa paie par virement, sans quitter la page.
      </p>
      <p className="actions">
        <button onClick={open} type="button">
          Essayer avec une nouvelle facture
        </button>
        {session && !shown ? (
          <button onClick={() => setShown(true)} type="button">
            Reprendre le paiement en cours
          </button>
        ) : null}
      </p>
      <dialog className="checkout-dialog" onClose={() => setShown(false)} ref={dialog}>
        {session ? <Transfer onConfirm={confirm} onDeclare={declare} view={session.view} /> : null}
        <button className="quiet" onClick={() => setShown(false)} type="button">
          Fermer
        </button>
      </dialog>
    </section>
  )
}
