// Ce que la clinique sait d'une facture, relu au retour sur cet onglet.
import { useEffect, useState } from 'react'
import { act, billingClient } from '../factures/client.js'
import type { Run } from './scenario.js'
import { CHANGED } from './scenario.js'

export const money = (amount: number, currency: string) =>
  `${amount.toLocaleString('fr')} ${currency}`

const STATUS: Record<string, string> = {
  draft: 'brouillon',
  open: 'à payer',
  settled: 'payée',
  void: 'annulée',
}

const PAYMENT: Record<string, string> = {
  failed: 'échoué',
  initiated: 'commencé',
  processing: 'en vérification',
  succeeded: 'confirmé',
}

const read = async (invoiceId: string) => {
  const [invoice, payments] = await Promise.all([
    billingClient.invoicing.get({ invoiceId }),
    billingClient.payments.list({ target: { id: invoiceId, type: 'invoice' } }),
  ])
  const attempts = await Promise.all(
    payments.map(async (payment) => {
      const whole = await billingClient.payments.get({ paymentId: payment.id })
      return { attempt: whole?.attempts.at(-1), payment }
    }),
  )
  return { attempts, invoice }
}

const download = async (id: string) => {
  const file = await billingClient.invoicing.getDocument({ id, type: 'invoice' })
  if (file.status !== 'ready') {
    return 'Le PDF n’est pas encore prêt.'
  }
  const link = document.createElement('a')
  link.href = `data:${file.contentType};base64,${file.base64}`
  link.download = file.fileName ?? 'facture.pdf'
  link.click()
  return `${file.fileName} téléchargé.`
}

export const InvoiceCard = ({ invoiceId, pending, run }: Run & { invoiceId: string }) => {
  const [data, setData] = useState<Awaited<ReturnType<typeof read>>>()
  useEffect(() => {
    const load = async () => setData(await read(invoiceId))
    load()
    // Après un geste, et au retour de l'onglet de paiement, la carte se relit.
    addEventListener(CHANGED, load)
    addEventListener('focus', load)
    return () => {
      removeEventListener(CHANGED, load)
      removeEventListener('focus', load)
    }
  }, [invoiceId])
  if (!data?.invoice) {
    return null
  }
  const { attempts, invoice } = data
  return (
    <div className="card">
      <p>
        <strong>{invoice.number}</strong> · {STATUS[invoice.status] ?? invoice.status} · total{' '}
        {money(invoice.totalMinor, invoice.currency)} · reste dû{' '}
        <strong>{money(invoice.dueMinor, invoice.currency)}</strong>
      </p>
      {attempts.length === 0 ? (
        <p className="muted">Aucun paiement pour l’instant.</p>
      ) : (
        <ul>
          {attempts.map(({ attempt, payment }) => (
            <li key={payment.id}>
              {money(payment.amountMinor, payment.currency)}{' '}
              {attempt?.provider === 'manual' ? 'versés directement' : 'par Notch Pay'} :{' '}
              {PAYMENT[payment.status] ?? payment.status}{' '}
              {payment.status === 'processing' && attempt?.provider === 'manual' ? (
                <button
                  disabled={pending}
                  onClick={() =>
                    run(async () => {
                      await billingClient.payments.manual.confirm({ attemptId: attempt.id })
                      return 'Confirmé au guichet : la facture avance.'
                    })
                  }
                  type="button"
                >
                  Confirmer au guichet
                </button>
              ) : null}
              {payment.status !== 'succeeded' && attempt?.provider.startsWith('notchpay') ? (
                <button disabled={pending} onClick={() => run(() => act('phone'))} type="button">
                  Valider sur le téléphone d’Awa
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <button disabled={pending} onClick={() => run(() => download(invoiceId))} type="button">
        Télécharger la facture PDF
      </button>
    </div>
  )
}
