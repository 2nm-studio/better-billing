// La page de Billing, lue dans ses sources : ici la base vit dans le navigateur, sans serveur.
// Le portail de paiement : la clinique ouvre un lien, Awa paie, le guichet confirme.

import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import type { CheckoutClient } from '../../../../packages/better-billing/src/plugins/checkout/react/index.js'
import { CheckoutPage } from '../../../../packages/better-billing/src/plugins/checkout/react/index.js'
import { advanceClock } from '../composition/clock.js'
import { billing } from './billing.js'
import { HeadlessDemo } from './headless.js'
import { confirmOnPhone } from './notchpay-demo.js'

const awa = { details: { emails: [{ address: 'awa@example.com' }], name: 'Awa Ndiaye' } }
const stay = {
  lines: [{ description: 'Chambre, nuit', quantity: 2, unitAmountMinor: 15_000 }],
  recipient: { ...awa, ref: { id: 'p-42', type: 'patient' } },
}

interface Opened {
  readonly sessionId: string
  readonly url: string
}

interface Waiting {
  readonly attemptId: string
  readonly provider: string
}

/** Gardé hors des pages : passer de l'une à l'autre ne doit rien perdre. */
const demo: { opened?: Opened | undefined; waiting?: Waiting | undefined } = {}

/** Le jeton est vérifié avant : la page appelle ensuite comme votre serveur le ferait. */
const clientOf = (sessionId: string): CheckoutClient => {
  const holder = billing.checkout
  return {
    document: async (ref) => await holder.document({ ...ref, sessionId }),
    get: async () => await holder.get({ sessionId }),
    pay: async (chosen) => {
      const attempt = await holder.pay({ ...chosen, sessionId })
      demo.waiting = { attemptId: attempt.attemptId, provider: chosen.provider }
      return attempt
    },
    regenerate: async (ref) => await holder.regenerateDocument({ ...ref, sessionId }),
  }
}

const issueStay = async () => {
  const { invoiceId } = await billing.invoicing.issue({
    ...stay,
    idempotencyKey: crypto.randomUUID(),
  })
  return { id: invoiceId, type: 'invoice' as const }
}

const openSession = async (): Promise<Opened> =>
  await billing.checkout.createHostedSession({
    partial: { minimumMinor: 10_000, mode: 'free' },
    target: await issueStay(),
  })

/** La page qu'Awa ouvre : celle du plugin, sans rien du playground autour. */
export const PayerPage = () => {
  const { token = '' } = useParams()
  const [sessionId, setSessionId] = useState<string | null>()
  useEffect(() => {
    billing.checkout.resolve({ token }).then((found) => setSessionId(found?.sessionId ?? null))
  }, [token])
  const client = useMemo(() => (sessionId ? clientOf(sessionId) : undefined), [sessionId])
  return (
    <main className="payer">
      {client ? <CheckoutPage client={client} /> : null}
      {sessionId === null ? (
        <p>Ce lien n'existe plus. La base d'essai repart à chaque rechargement.</p>
      ) : null}
    </main>
  )
}

export const CheckoutDemoPage = () => {
  const [opened, setOpened] = useState(demo.opened)
  const [waiting, setWaiting] = useState(demo.waiting)
  const open = async () => {
    demo.opened = await openSession()
    setOpened(demo.opened)
  }
  const confirm = async ({ attemptId, provider }: Waiting) => {
    if (provider.startsWith('notchpay')) {
      confirmOnPhone()
      await billing.$runTask('payments.verify')
    } else {
      await billing.payments.manual.confirm({ attemptId })
    }
    demo.waiting = undefined
    setWaiting(undefined)
  }
  // Personne ne valide sur le téléphone : la tâche constate le délai dépassé.
  const expire = async () => {
    advanceClock(2 * 60 * 60 * 1000)
    await billing.$runTask('payments.verify')
    demo.waiting = undefined
    setWaiting(undefined)
  }
  return (
    <>
      <h1>Portail de paiement</h1>
      <p>
        La clinique émet une facture et ouvre un lien. Awa paie, en une ou plusieurs fois. Aucun
        argent ne circule ; Notch Pay est simulé.
      </p>
      <p className="actions">
        <button onClick={open} type="button">
          Créer un lien de paiement
        </button>
        {waiting ? (
          <button onClick={async () => await confirm(waiting)} type="button">
            Confirmer le paiement d'Awa
          </button>
        ) : null}
        {waiting?.provider.startsWith('notchpay') ? (
          <button onClick={expire} type="button">
            Laisser passer deux heures
          </button>
        ) : null}
      </p>
      {opened ? (
        <p>
          <Link to={new URL(opened.url).pathname}>Ouvrir la page de paiement d'Awa</Link>
        </p>
      ) : null}
      <HeadlessDemo
        create={async () =>
          await billing.checkout.createHeadlessSession({ target: await issueStay() })
        }
      />
    </>
  )
}
