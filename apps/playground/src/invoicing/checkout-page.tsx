// Le portail de paiement : la clinique ouvre un lien, Awa paie, le guichet confirme.
import { sessionCaller } from '@2nm-studio/better-billing/checkout'
import { invoiceTarget } from '@2nm-studio/better-billing/checkout/contract'
import type { CheckoutClient } from '@2nm-studio/better-billing/checkout/react'
import { CheckoutPage } from '@2nm-studio/better-billing/checkout/react'
import { useMemo, useState } from 'react'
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

export const CheckoutDemoPage = () => {
  const [opened, setOpened] = useState<Opened>()
  const [attemptId, setAttemptId] = useState<string>()
  const [round, setRound] = useState(0)
  // `round` change après la confirmation : un client neuf fait relire la page.
  const client = useMemo(
    () => (opened ? { ...clientOf(opened.sessionId, setAttemptId), round } : undefined),
    [opened, round],
  )
  const confirm = async (id: string) => {
    await billing.payments.manual.confirm({ attemptId: id })
    setAttemptId(undefined)
    setRound(round + 1)
  }
  return (
    <>
      <h1>Portail de paiement</h1>
      <p>
        La clinique émet une facture et ouvre un lien. Awa paie par virement, en une ou plusieurs
        fois. Aucun argent ne circule.
      </p>
      <p className="actions">
        <button onClick={async () => setOpened(await openSession())} type="button">
          Créer un lien de paiement
        </button>
        {attemptId ? (
          <button onClick={async () => await confirm(attemptId)} type="button">
            Confirmer le virement (guichet)
          </button>
        ) : null}
      </p>
      {opened && client ? (
        <>
          <p className="muted">
            Lien envoyé à Awa : <code>{opened.url.slice(0, 48)}…</code>
          </p>
          <CheckoutPage client={client} key={opened.sessionId} merchant="Clinique Akwa" />
        </>
      ) : null}
    </>
  )
}
