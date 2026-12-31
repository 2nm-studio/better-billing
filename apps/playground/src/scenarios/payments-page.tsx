// Paiements : de l'argent annoncé à l'argent vérifié.
import { act } from '../factures/client.js'
import { useRun, useStored } from './hooks.js'
import { InvoiceCard } from './invoice-card.js'
import { Outside, Said, Scenario, Step } from './scenario.js'

const Issue = ({
  calls,
  done,
}: {
  calls: ReturnType<typeof useRun>
  done: (id: string) => void
}) => (
  <button
    disabled={calls.pending}
    onClick={() =>
      calls.run(async () => {
        const answer = await act('billTo', { recipient: 'p-43' })
        done(answer.invoiceId ?? '')
        return answer
      })
    }
    type="button"
  >
    Facturer Jean 25 000
  </button>
)

const Transfer = () => {
  const calls = useRun()
  const { pending, run } = calls
  const [invoiceId, setInvoiceId] = useStored('payments.transfer')
  return (
    <ol className="steps">
      <Step what="La clinique émet une facture.">
        <Issue calls={calls} done={setInvoiceId} />
      </Step>
      <Step what="Jean dit avoir viré l’argent. Rien n’est encore payé : c’est une annonce.">
        <button
          disabled={pending || !invoiceId}
          onClick={() => run(() => act('declare', { invoiceId }))}
          type="button"
        >
          Jean annonce son virement
        </button>
        {invoiceId ? <InvoiceCard invoiceId={invoiceId} {...calls} /> : null}
      </Step>
      <Step what="Vous consultez le relevé : « Confirmer au guichet » ci-dessus, ou rejetez.">
        <button
          disabled={pending || !invoiceId}
          onClick={() => run(() => act('reject', { invoiceId }))}
          type="button"
        >
          Rejeter le virement
        </button>
        <Said said={calls.said} />
      </Step>
    </ol>
  )
}

const Methods = () => {
  const calls = useRun()
  const [invoiceId, setInvoiceId] = useStored('payments.methods')
  return (
    <ol className="steps">
      <Step what="La clinique émet une facture.">
        <Issue calls={calls} done={setInvoiceId} />
      </Step>
      <Step what="Jean choisit : deux banques, trois mobile money, et Notch Pay branché deux fois.">
        {invoiceId ? (
          <>
            <Outside href={`/payer/${invoiceId}`}>Ouvrir la page de paiement</Outside>
            <InvoiceCard invoiceId={invoiceId} {...calls} />
          </>
        ) : null}
        <Said said={calls.said} />
      </Step>
    </ol>
  )
}

export const PaymentsPage = () => (
  <>
    <h1>Paiements</h1>
    <p>
      Le plugin <code>payments</code> : des prestataires branchés, des tentatives suivies. Un
      paiement n’est acquis que confirmé.
    </p>
    <Scenario
      admin="paiements"
      code={`await billing.payments.manual.declare({ amountMinor, currency, payer, reference, target })
await billing.payments.manual.confirm({ attemptId }) // ou reject({ attemptId, note })`}
      story="Votre client paie hors ligne : virement, mobile money, espèces."
      title="Un virement annoncé, puis vérifié"
    >
      <Transfer />
    </Scenario>
    <Scenario
      admin="paiements"
      code={`payments({
  providers: [
    manualProvider({ methods: [bankTransfer(uba), bankTransfer(afriland), mobileMoneyTransfer(mtn)] }),
    notchPayProvider({ id: 'notchpayDemo', label }), // le même prestataire,
    notchPayProvider({ id: 'notchpay', label }),     // deux comptes
  ],
})`}
      story="Vous proposez plusieurs moyens, parfois deux comptes du même prestataire."
      title="Laisser le client choisir"
    >
      <Methods />
    </Scenario>
  </>
)
