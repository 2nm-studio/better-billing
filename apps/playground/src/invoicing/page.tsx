// Factures : quatre situations, sur l'application serveur.
import { useState } from 'react'
import { act, billingClient, read } from '../factures/client.js'
import { useRun, useStored } from '../scenarios/hooks.js'
import { InvoiceCard, money } from '../scenarios/invoice-card.js'
import { Said, Scenario, Step } from '../scenarios/scenario.js'
import type { Sent } from '../server/billing.js'

const PAYER = { id: 'p-42', type: 'patient' }

const Stay = () => {
  const calls = useRun()
  const { pending, run } = calls
  const [invoiceId, setInvoiceId] = useStored('stay.invoice')
  return (
    <ol className="steps">
      <Step what="Deux nuits à 15 000 avec 10 % de réduction, des analyses à 10 000, 5 % sur la facture, TVA 19,25 %.">
        <button
          disabled={pending}
          onClick={() =>
            run(async () => {
              const done = await act('issue')
              setInvoiceId(done.invoiceId ?? '')
              return done
            })
          }
          type="button"
        >
          Facturer le séjour d’Awa
        </button>
      </Step>
      <Step what="La facture a son numéro, son PDF et son reste dû. Encaissez 20 000 au guichet.">
        {invoiceId ? <InvoiceCard invoiceId={invoiceId} {...calls} /> : null}
        <button
          disabled={pending || !invoiceId}
          onClick={() =>
            run(async () => {
              await billingClient.payments.manual.record({
                amountMinor: 20_000,
                currency: 'XAF',
                payer: PAYER,
                target: { id: invoiceId, type: 'invoice' },
              })
              return `${money(20_000, 'XAF')} encaissés : un reçu part à Awa.`
            })
          }
          type="button"
        >
          Encaisser 20 000 au guichet
        </button>
        <Said said={calls.said} />
      </Step>
    </ol>
  )
}

const Quote = () => {
  const calls = useRun()
  const { pending, run } = calls
  const [quoteId, setQuoteId] = useStored('quote.id')
  const [invoiceId, setInvoiceId] = useStored('quote.invoice')
  return (
    <ol className="steps">
      <Step what="Avant l’opération, la clinique propose un prix.">
        <button
          disabled={pending}
          onClick={() =>
            run(async () => {
              const done = await act('quote')
              setQuoteId(done.quoteId ?? '')
              setInvoiceId('')
              return done
            })
          }
          type="button"
        >
          Proposer un devis
        </button>
      </Step>
      <Step what="Awa accepte : le devis devient une facture, sans ressaisie.">
        <button
          disabled={pending || !quoteId || Boolean(invoiceId)}
          onClick={() =>
            run(async () => {
              const done = await act('convert', { number: 'Le devis', quoteId })
              setInvoiceId(done.invoiceId ?? '')
              return done
            })
          }
          type="button"
        >
          Facturer le devis
        </button>
        {invoiceId ? <InvoiceCard invoiceId={invoiceId} {...calls} /> : null}
        <Said said={calls.said} />
      </Step>
    </ol>
  )
}

const Mistake = () => {
  const calls = useRun()
  const { pending, run } = calls
  const [invoiceId, setInvoiceId] = useStored('mistake.invoice')
  return (
    <ol className="steps">
      <Step what="Une facture est partie.">
        <button
          disabled={pending}
          onClick={() =>
            run(async () => {
              const done = await act('issue')
              setInvoiceId(done.invoiceId ?? '')
              return done
            })
          }
          type="button"
        >
          Émettre la facture
        </button>
        {invoiceId ? <InvoiceCard invoiceId={invoiceId} {...calls} /> : null}
      </Step>
      <Step what="Une facture émise ne se modifie pas : on la corrige par un avoir ou une note de débit, ou on l’annule.">
        <button
          disabled={pending || !invoiceId}
          onClick={() => run(() => act('creditNote', { invoiceId }))}
          type="button"
        >
          Faire un avoir de 10 000
        </button>
        <button
          disabled={pending || !invoiceId}
          onClick={() => run(() => act('debitNote', { invoiceId }))}
          type="button"
        >
          Ajouter 5 000 oubliés
        </button>
        <button
          disabled={pending || !invoiceId}
          onClick={() => run(() => act('void', { invoiceId, number: 'La facture' }))}
          type="button"
        >
          Annuler la facture
        </button>
        <Said said={calls.said} />
      </Step>
    </ol>
  )
}

const Reminder = () => {
  const calls = useRun()
  const { pending, run } = calls
  const [invoiceId, setInvoiceId] = useStored('reminder.invoice')
  const [sent, setSent] = useState<Sent[]>([])
  const refresh = async () => setSent((await read<{ sent: Sent[] }>('/app/state')).sent.slice(0, 5))
  return (
    <ol className="steps">
      <Step what="La facture est à payer dans neuf jours.">
        <button
          disabled={pending}
          onClick={() =>
            run(async () => {
              const done = await act('issue')
              setInvoiceId(done.invoiceId ?? '')
              await refresh()
              return done
            })
          }
          type="button"
        >
          Émettre la facture
        </button>
        {invoiceId ? <InvoiceCard invoiceId={invoiceId} {...calls} /> : null}
      </Step>
      <Step what="Awa ne paie pas. Avancez d’une semaine : le rappel part tout seul.">
        <button
          disabled={pending || !invoiceId}
          onClick={() =>
            run(async () => {
              const done = await act('week')
              await refresh()
              return done
            })
          }
          type="button"
        >
          Avancer d’une semaine
        </button>
        <Said said={calls.said} />
        {sent.length > 0 ? (
          <ul>
            {sent.map(({ attachment, key, subject, to }) => (
              <li key={key}>
                {subject}, à {to}
                {attachment ? ` (${attachment})` : ''}
              </li>
            ))}
          </ul>
        ) : null}
      </Step>
    </ol>
  )
}

export const InvoicingPage = () => (
  <>
    <h1>Factures</h1>
    <p>
      Le plugin <code>invoicing</code> : ce que la clinique fait de ses factures. Quatre situations,
      à jouer dans l’ordre que vous voulez.
    </p>
    <Scenario
      admin="factures"
      code={`const invoice = await billing.invoicing.issue({
  recipient: { ref: { type: 'patient', id: 'p-42' } },
  lines: [{ description: 'Chambre, nuit', quantity: 2, unitAmountMinor: 15_000 }],
  dueOn,
  idempotencyKey,
})`}
      story="Awa quitte la clinique après deux nuits."
      title="Facturer un séjour et encaisser"
    >
      <Stay />
    </Scenario>
    <Scenario
      admin="devis"
      code={`const quote = await billing.invoicing.issueQuote({ recipient, lines, idempotencyKey })
const invoice = await billing.invoicing.convertQuote({ quoteId, idempotencyKey })`}
      story="Awa veut connaître le prix avant de s’engager."
      title="Proposer un devis, puis le facturer"
    >
      <Quote />
    </Scenario>
    <Scenario
      admin="factures"
      code={`await billing.invoicing.issueCreditNote({ invoiceId, lines, reason, idempotencyKey })
await billing.invoicing.issueDebitNote({ invoiceId, lines, reason, idempotencyKey })
await billing.invoicing.void({ invoiceId, releaseMoney: true })`}
      story="La facture d’Awa est fausse."
      title="Corriger une erreur"
    >
      <Mistake />
    </Scenario>
    <Scenario
      admin="factures"
      code={`workflows([invoiceRemindersWorkflow({ offsetsDays: [-3, 1, 7] })])
// votre planificateur appelle la tâche ; les rappels dus partent
await billing.$runTask('workflows.advance')`}
      story="Awa oublie de payer."
      title="Relancer sans y penser"
    >
      <Reminder />
    </Scenario>
  </>
)
