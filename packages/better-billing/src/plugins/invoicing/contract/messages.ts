/** Les messages d'`invoicing`, remplaçables par ceux de l'application. */
import { z } from 'zod'
import { defineMessage } from '../../notifications/contract/index.js'

const Amount = z.number().int()
const Text = z.string().min(1)

export const invoiceMessageInput = z.object({
  currency: Text,
  dueMinor: Amount,
  dueOn: z.string().nullable(),
  number: Text,
  /** Sur un rappel : jours avant (négatif) ou après l'échéance. */
  offsetDays: z.number().int().optional(),
})

export const receiptMessageInput = z.object({ amountMinor: Amount, currency: Text, number: Text })

const money = (minor: number, currency: string): string => {
  const amounts = new Intl.NumberFormat('fr-FR', { currency, style: 'currency' })
  return amounts.format(minor / 10 ** (amounts.resolvedOptions().maximumFractionDigits ?? 0))
}

const day = (value: string): string =>
  new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(value))

const before = (dueOn: string | null): string => (dueOn ? ` avant le ${day(dueOn)}` : '')

export const invoiceIssuedMessage = defineMessage({
  build: ({ currency, dueMinor, dueOn, number }) => ({
    subject: `Facture ${number}`,
    text: `Votre facture ${number} : ${money(dueMinor, currency)} à payer${before(dueOn)}.`,
  }),
  channel: 'email',
  id: 'invoicing.invoice-issued',
  input: invoiceMessageInput,
})

export const receiptIssuedMessage = defineMessage({
  build: ({ amountMinor, currency, number }) => ({
    subject: `Reçu ${number}`,
    text: `Nous avons reçu ${money(amountMinor, currency)}. Votre reçu porte le numéro ${number}.`,
  }),
  channel: 'email',
  id: 'invoicing.receipt-issued',
  input: receiptMessageInput,
})

export const invoiceReminderMessage = defineMessage({
  build: ({ currency, dueMinor, dueOn, number }) => ({
    subject: `Rappel : facture ${number}`,
    text: `Il reste ${money(dueMinor, currency)} à payer sur la facture ${number}${
      dueOn ? `, à échéance du ${day(dueOn)}` : ''
    }.`,
  }),
  channel: 'email',
  id: 'invoicing.invoice-reminder',
  input: invoiceMessageInput,
})
