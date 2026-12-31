// Portail de paiement : quatre situations, sur l'application serveur.
import { act, billingClient } from '../factures/client.js'
import { useRun, useStored } from '../scenarios/hooks.js'
import { InvoiceCard } from '../scenarios/invoice-card.js'
import { Outside, Said, Scenario, Step } from '../scenarios/scenario.js'
import { HeadlessDemo } from './headless.js'

const Link = ({ partial, name }: { name: string; partial: boolean }) => {
  const calls = useRun()
  const { pending, run } = calls
  const [invoiceId, setInvoiceId] = useStored(`${name}.invoice`)
  const [url, setUrl] = useStored(`${name}.url`)
  return (
    <ol className="steps">
      <Step what="La clinique facture le séjour et envoie un lien à Awa.">
        <button
          disabled={pending}
          onClick={() =>
            run(async () => {
              const issued = await act('issue')
              const link = await act('link', { invoiceId: issued.invoiceId ?? '', partial })
              setInvoiceId(issued.invoiceId ?? '')
              setUrl(link.url ?? '')
              return `${issued.message} ${link.message}`
            })
          }
          type="button"
        >
          Facturer et créer le lien
        </button>
      </Step>
      <Step
        what={
          partial
            ? 'Awa ouvre le lien, choisit un virement ou l’argent mobile, et déclare un premier versement.'
            : 'Awa ouvre le lien et choisit MTN MoMo « via Notch Pay ».'
        }
      >
        {url ? (
          <Outside href={url}>Ouvrir la page de paiement d’Awa</Outside>
        ) : (
          <p className="muted">Le lien apparaît après l’étape 1.</p>
        )}
      </Step>
      <Step
        what={
          partial
            ? 'Revenez ici : la clinique retrouve l’argent sur son compte et confirme.'
            : 'Revenez ici : Awa valide sur son téléphone, le prestataire confirme seul.'
        }
      >
        {invoiceId ? <InvoiceCard invoiceId={invoiceId} {...calls} /> : null}
        <Said said={calls.said} />
      </Step>
    </ol>
  )
}

const Cancelled = () => {
  const calls = useRun()
  const { pending, run } = calls
  const [url, setUrl] = useStored('cancelled.url')
  const [sessionId, setSessionId] = useStored('cancelled.session')
  return (
    <ol className="steps">
      <Step what="La clinique envoie un lien.">
        <button
          disabled={pending}
          onClick={() =>
            run(async () => {
              const issued = await act('issue')
              const link = await act('link', { invoiceId: issued.invoiceId ?? '' })
              setUrl(link.url ?? '')
              setSessionId(link.sessionId ?? '')
              return link
            })
          }
          type="button"
        >
          Créer le lien
        </button>
        {url ? <Outside href={url}>L’ouvrir</Outside> : null}
      </Step>
      <Step what="Elle s’est trompée : elle annule le lien. Rouvrez-le.">
        <button
          disabled={pending || !sessionId}
          onClick={() => run(() => act('cancelLink', { sessionId }))}
          type="button"
        >
          Annuler le lien
        </button>
        <Said said={calls.said} />
      </Step>
    </ol>
  )
}

export const PortalPage = () => (
  <>
    <h1>Portail de paiement</h1>
    <p>
      Le plugin <code>checkout</code> : comment un client vous paie. Quatre situations, à jouer dans
      l’ordre que vous voulez. Aucun argent ne circule ; Notch Pay est simulé.
    </p>
    <Scenario
      admin="liens"
      code={`// serveur : un lien qui accepte plusieurs versements
const { url } = await billing.checkout.createHostedSession({
  target: { type: 'invoice', id: invoiceId },
  partial: { mode: 'free', minimumMinor: 10_000 },
})

// guichet : la clinique a retrouvé le virement
await billing.payments.manual.confirm({ attemptId })`}
      story="Awa sort de la clinique avec 41 917 XAF à payer. Elle verse ce qu’elle peut aujourd’hui, le reste plus tard."
      title="Payer en plusieurs fois, confirmé au guichet"
    >
      <Link name="partial" partial />
    </Scenario>
    <Scenario
      admin="paiements"
      code={`payments({ providers: [
  manualProvider({ methods: [bankTransfer(…), mobileMoneyTransfer(…)] }),
  notchPayProvider({ publicKey }),
  notchPayProvider({ publicKey, id: 'notchpayDemo', badge: 'Démo' }),
] })
// Notch Pay confirme lui-même, par webhook ou par la tâche payments.verify`}
      story="Awa paie par MTN MoMo. Personne à la clinique n’a rien à confirmer."
      title="Payer par un prestataire, sans guichet"
    >
      <Link name="notchpay" partial={false} />
    </Scenario>
    <Scenario
      admin="liens"
      code={`await billing.checkout.cancelSession({ sessionId })
// le lien ouvre alors une page « lien inutilisable »`}
      story="Le montant était faux. Le lien déjà envoyé ne doit plus permettre de payer."
      title="Annuler un lien envoyé"
    >
      <Cancelled />
    </Scenario>
    <Scenario
      admin="liens"
      code={`const { sessionId, token } = await billingClient.checkout.createHeadlessSession({
  target: { type: 'invoice', id: invoiceId },
})
const view = await billingClient.checkout.get({ sessionId }, { token })
await billingClient.checkout.pay({ sessionId, … }, { token })`}
      story="Votre application dessine son propre écran de paiement : pas de redirection, pas d’autre onglet."
      title="Payer depuis votre propre écran"
    >
      <HeadlessDemo
        create={async () => {
          const issued = await act('issue')
          return await billingClient.checkout.createHeadlessSession({
            target: { id: issued.invoiceId ?? '', type: 'invoice' },
          })
        }}
      />
    </Scenario>
  </>
)
