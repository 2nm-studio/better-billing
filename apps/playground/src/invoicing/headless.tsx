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
      <h2>Votre propre écran</h2>
      <p>Aucune page de Billing : le serveur ouvre une session, cet écran la paie par le SDK.</p>
      <p className="actions">
        <button onClick={open} type="button">
          Ouvrir une session headless
        </button>
      </p>
      {session ? (
        <>
          <p>
            Reste dû : {session.view.dueMinor} {session.view.currency}
          </p>
          {session.view.state === 'processing' ? (
            <p>En vérification.</p>
          ) : (
            <form onSubmit={declare}>
              <label>
                Référence du virement
                <input name="reference" required />
              </label>
              <button type="submit">Déclarer le virement</button>
            </form>
          )}
        </>
      ) : null}
    </section>
  )
}
