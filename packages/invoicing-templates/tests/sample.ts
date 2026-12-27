import { createHash } from 'node:crypto'
import type { DocumentData } from '@2nm-studio/better-billing/invoicing/contract'

export const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGNwtjgFRwzEcQAIAhRRrc3fgAAAAABJRU5ErkJggg=='

export const data: DocumentData = {
  colors: { primary: '#4338CA' },
  dueOn: '14 février 2027',
  issuedAt: '2027-01-15T08:00:00.000Z',
  issuedOn: '15 janvier 2027',
  issuer: { legal: 'Clinique · NIU M01', lines: ['Douala'], name: 'Clinique du Littoral' },
  lines: [
    {
      amount: '27 000 FCFA',
      label: 'Nuit',
      note: 'Réduction de 3 000',
      quantity: 2,
      unit: '15 000',
    },
  ],
  logo: PNG,
  number: 'FAC-000001',
  paymentUrl: 'https://pay.example.com/f/1',
  recipient: { legal: 'Awa', lines: [], name: 'Awa #panic("x") $x$ *gras*' },
  state: 'open',
  total: '41 917 FCFA',
  totals: [['Sous-total', '37 000 FCFA']],
  variables: { payment: 'Par Mobile Money', terms: 'Acompte à l’admission.' },
}

export const receipt: DocumentData = {
  ...data,
  amount: '20 000 FCFA',
  lines: [],
  reference: 'MP1',
  settles: { due: '21 917', number: 'FAC-000001', paid: '20 000', total: '41 917' },
  state: 'paid',
}

export const quote: DocumentData = { ...data, validUntil: '14 février 2027' }

export const long: DocumentData = {
  ...data,
  lines: Array.from({ length: 60 }, (_, index) => ({
    amount: '1',
    label: `Acte ${index}`,
    note: '',
    quantity: 1,
    unit: '1',
  })),
}

export const hash = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

export const head = (bytes: Uint8Array): string => Buffer.from(bytes.slice(0, 5)).toString('latin1')

export const adjustment: DocumentData = {
  ...data,
  reason: 'Geste commercial',
  settles: { due: '1 000', number: 'FAC-000001', paid: '0', total: '41 917' },
}

export const refund: DocumentData = {
  ...receipt,
  method: 'Espèces',
  reason: 'Trop-perçu',
  settles: undefined,
}

export const cases = [
  ['credit-note', adjustment],
  ['debit-note', adjustment],
  ['refund', refund],
  ['invoice', data],
  ['invoice', { ...data, paidOn: '20 janvier 2027', state: 'paid' }],
  ['invoice', { ...data, logo: undefined, state: 'voided', voidedOn: '18 janvier 2027' }],
  ['invoice', long],
  ['receipt', receipt],
  ['receipt', { ...receipt, settles: undefined }],
  ['quote', quote],
] as const
