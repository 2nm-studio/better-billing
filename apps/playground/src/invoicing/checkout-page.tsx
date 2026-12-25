// Le portail de paiement : la clinique ouvre un lien, Awa paie, le guichet confirme.
import { sessionCaller } from '@2nm-studio/better-billing/checkout'
import { invoiceTarget } from '@2nm-studio/better-billing/checkout/contract'
import type { CheckoutClient } from '@2nm-studio/better-billing/checkout/react'
import { CheckoutPage } from '@2nm-studio/better-billing/checkout/react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { billing } from './billing.js'

const awa = { details: { email: 'awa@example.com', name: 'Awa Ndiaye' } }
const stay = {
  lines: [{ description: 'Chambre, nuit', quantity: 2, unitAmountMinor: 15_000 }],
  recipient: { ...awa, ref: { id: 'p-42', type: 'patient' } },
}

interface Opened {
  readonly sessionId: string
  readonly url: string
}

/** La page parle à la bibliothèque au nom du porteur du lien. */
const clientOf = (sessionId: string, onAttempt: (attemptId: string) => void): CheckoutClient => {
  const holder = billing.$as(sessionCaller(sessionId)).checkout
  return {
    document: async (ref) => await holder.document({ ...ref, sessionId }),
    get: async () => await holder.get({ sessionId }),
    pay: async (chosen) => {
      const attempt = await holder.pay({ ...chosen, sessionId })
      onAttempt(attempt.attemptId)
      return attempt
    },
    regenerate: async (ref) => await holder.regenerateDocument({ ...ref, sessionId }),
  }
}

const openSession = async (): Promise<Opened> => {
  const { invoiceId } = await billing.invoicing.issue({
    ...stay,
    idempotencyKey: crypto.randomUUID(),
  })
  return await billing.checkout.createSession({
    partial: { minimumMinor: 10_000, mode: 'free' },
    target: invoiceTarget(invoiceId),
  })
}

/** La page qu'Awa ouvre : seule, comme chez vous, avec le bouton du guichet pour l'essai. */
export const PayerPage = () => {
  const { token = '' } = useParams()
  const [sessionId, setSessionId] = useState<string | null>()
  const [attemptId, setAttemptId] = useState<string>()
  const [round, setRound] = useState(0)
  useEffect(() => {
    billing.checkout.resolve({ token }).then((found) => setSessionId(found?.sessionId ?? null))
  }, [token])
  // `round` change après la confirmation : un client neuf fait relire la page.
  const client = useMemo(
    () => (sessionId ? { ...clientOf(sessionId, setAttemptId), round } : undefined),
    [sessionId, round],
  )
  const confirm = async (id: string) => {
    await billing.payments.manual.confirm({ attemptId: id })
    setAttemptId(undefined)
    setRound(round + 1)
  }
  return (
    <main className="payer">
      {client ? (
        <CheckoutPage client={client} logo="/logos/clinique-akwa.svg" merchant="Clinique Akwa" />
      ) : null}
      {sessionId === null ? (
        <p>Ce lien n'existe plus. La base d'essai repart à chaque rechargement.</p>
      ) : null}
      <p className="actions">
        <Link to="/paiement">Retour au playground</Link>
        {attemptId ? (
          <button onClick={async () => await confirm(attemptId)} type="button">
            Confirmer le virement (guichet)
          </button>
        ) : null}
      </p>
    </main>
  )
}

export const CheckoutDemoPage = () => {
  const [opened, setOpened] = useState<Opened>()
  return (
    <>
      <h1>Portail de paiement</h1>
      <p>
        La clinique émet une facture et ouvre un lien. Awa paie, en une ou plusieurs fois. Aucun
        argent ne circule.
      </p>
      <p className="actions">
        <button onClick={async () => setOpened(await openSession())} type="button">
          Créer un lien de paiement
        </button>
      </p>
      {opened ? (
        <p>
          <Link to={new URL(opened.url).pathname}>Ouvrir la page de paiement d'Awa</Link>
        </p>
      ) : null}
    </>
  )
}
