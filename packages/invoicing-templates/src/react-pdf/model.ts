/** Ce que dit chaque document, sans mise en page. */
import type { DocumentData } from '@2nm-studio/better-billing/invoicing/contract'

export type Kind = 'credit-note' | 'debit-note' | 'invoice' | 'quote' | 'receipt' | 'refund'
type Row = readonly [string, string | undefined]

export interface Model {
  readonly amount?: { readonly label: string; readonly value: string | undefined } | undefined
  readonly lines?: string | undefined
  readonly meta: readonly Row[]
  readonly notes: readonly (readonly [string, string])[]
  readonly signatures: readonly string[]
  readonly title: string
  readonly to: string
  readonly url?: string | undefined
}

const filled = (notes: readonly Row[]): Model['notes'] =>
  notes.flatMap(([label, text]) => (text ? [[label, text] as const] : []))

const invoice = (data: DocumentData): Model => {
  const open = data.state === 'open'
  const url = open ? data.paymentUrl : undefined
  const shown = {
    open: {
      label: data.dueOn ? `À payer avant le ${data.dueOn}` : 'À payer à réception',
      end: ['Échéance', data.dueOn],
    },
    paid: { label: 'Facture payée', end: ['Payée le', data.paidOn] },
    voided: { label: 'Facture annulée, rien n’est à payer', end: ['Annulée le', data.voidedOn] },
  }[data.state]
  return {
    amount: { label: shown.label, value: data.total },
    lines: open ? 'Total à payer' : 'Total',
    meta: [['Numéro', data.number], ['Émise le', data.issuedOn], shown.end as unknown as Row],
    notes: filled([['Comment payer', open ? data.variables.payment : undefined]]),
    signatures: [],
    title: 'Facture',
    to: 'Facturé à',
    url,
  }
}

const adjustment = (title: string, data: DocumentData): Model => ({
  lines: 'Total',
  meta: [
    ['Numéro', data.number],
    ['Émis le', data.issuedOn],
    ['Facture', data.settles?.number],
  ],
  notes: filled([
    ['Motif', data.reason],
    ['Reste à payer sur la facture', data.settles?.due],
  ]),
  signatures: [],
  title,
  to: 'Adressé à',
})

export const modelOf = (kind: Kind, data: DocumentData): Model => {
  if (kind === 'invoice') {
    return invoice(data)
  }
  if (kind === 'quote') {
    return {
      lines: 'Total',
      meta: [
        ['Numéro', data.number],
        ['Établi le', data.issuedOn],
        ['Valable jusqu’au', data.validUntil],
      ],
      notes: filled([['Conditions', data.variables.terms]]),
      signatures: ['Bon pour accord, date et signature'],
      title: 'Devis',
      to: 'Proposé à',
    }
  }
  if (kind === 'receipt') {
    const { settles } = data
    return {
      amount: { label: 'Montant reçu', value: data.amount },
      meta: [
        ['Numéro', data.number],
        ['Reçu le', data.issuedOn],
        ['Référence', data.reference],
      ],
      notes: filled([
        [
          'Facture réglée',
          settles &&
            `${settles.number} : ${settles.paid} sur ${settles.total}, reste ${settles.due}`,
        ],
        ['Merci pour votre règlement', 'Gardez ce reçu : il prouve ce paiement.'],
      ]),
      signatures: [],
      title: 'Reçu',
      to: 'Reçu de',
    }
  }
  if (kind === 'refund') {
    return {
      amount: { label: 'Montant remis', value: data.amount },
      meta: [
        ['Numéro', data.number],
        ['Remis le', data.issuedOn],
        ['Référence', data.reference],
      ],
      notes: filled([
        ['Moyen', data.method],
        ['Motif', data.reason],
      ]),
      signatures: ['Signature du bénéficiaire', 'Signature de la caisse'],
      title: 'Pièce de caisse',
      to: 'Remis à',
    }
  }
  return adjustment(kind === 'credit-note' ? 'Avoir' : 'Note de débit', data)
}
