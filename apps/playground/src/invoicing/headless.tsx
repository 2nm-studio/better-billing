// Headless : l'application dessine son écran et parle à Billing avec le jeton.

import { createBillingClient } from '@2nm-studio/better-billing/client'
import type { SubmitEvent } from 'react'
import { useState } from 'react'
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

const Transfer = ({
  onDeclare,
  view,
}: {
  readonly onDeclare: (event: SubmitEvent<HTMLFormElement>) => Promise<void>
  readonly view: View
}) => {
  if (view.state === 'processing') {
    return (
      <output className="result">
        Virement déclaré. La facture sera réglée quand la clinique l'aura vérifié.
      </output>
    )
  }
  const transfer = view.options.find(({ method }) => method.startsWith('bank_transfer'))
  return transfer ? (
    <>
      <p>
        <strong>
          À payer :{' '}
          {new Intl.NumberFormat('fr-FR', { currency: view.currency, style: 'currency' }).format(
            view.dueMinor,
          )}
        </strong>
      </p>
      <p>{transfer.instructions?.value}</p>
      <form onSubmit={onDeclare}>
        <label>
          Référence donnée par votre banque
          <input name="reference" placeholder="Exemple : VIR-2026-0142" required type="text" />
        </label>
        <button type="submit">J'ai fait le virement</button>
      </form>
    </>
  ) : null
}

export const HeadlessDemo = ({
  create,
}: {
  readonly create: () => Promise<{ readonly sessionId: string; readonly token: string }>
}) => {
  const [session, setSession] = useState<Session>()
  const open = async () => {
    const { sessionId, token } = await create()
    setSession({ sessionId, token, view: await read(sessionId, token) })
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
    await remote.checkout.pay(
      {
        amountMinor: view.dueMinor,
        fields: { reference },
        method: transfer.method,
        provider: transfer.provider,
        sessionId,
      },
      { token },
    )
    setSession({ sessionId, token, view: await read(sessionId, token) })
  }
  return (
    <section>
      <h2>Payer depuis votre propre écran</h2>
      <p>
        Votre application peut se passer de la page de Billing et dessiner la sienne (« headless »).
        Ici, Awa paie par virement : elle l'envoie depuis sa banque, puis donne sa référence pour
        que la clinique le retrouve.
      </p>
      <p className="actions">
        <button onClick={open} type="button">
          Essayer avec une nouvelle facture
        </button>
      </p>
      {session ? <Transfer onDeclare={declare} view={session.view} /> : null}
    </section>
  )
}
