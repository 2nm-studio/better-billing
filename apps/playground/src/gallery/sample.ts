// Des documents d'exemple, pour voir le rendu de chaque thème.
import type { DocumentData, Signatory } from '@2nm-studio/better-billing/invoicing/contract'

const lines = [
  {
    amount: '45 000 FCFA',
    label: 'Consultation spécialisée',
    note: '',
    quantity: 1,
    unit: '45 000',
  },
  {
    amount: '54 000 FCFA',
    label: 'Nuit en chambre individuelle',
    note: 'Réduction de 6 000 FCFA',
    quantity: 2,
    unit: '30 000',
  },
  {
    amount: '18 500 FCFA',
    label: 'Analyses de laboratoire',
    note: '',
    quantity: 1,
    unit: '18 500',
  },
]

const party = (
  kind: Signatory['kind'],
  name: string,
  legal: string,
  rows: string[],
): Signatory => ({
  emails: [],
  fullName: name,
  kind,
  legal,
  lines: rows,
  missing: [],
  name,
  phones: [],
})

export const invoice: DocumentData = {
  colors: {},
  dueOn: '14 février 2027',
  issuedAt: '2027-01-15T08:00:00.000Z',
  issuedOn: '15 janvier 2027',
  issuer: party('organization', 'Clinique du Littoral', 'Clinique du Littoral · NIU M012', [
    'Rue Joss, Douala',
    '+237 600 00 00 00',
  ]),
  lines,
  number: 'FAC-000042',
  paymentUrl: 'https://pay.example.com/f/42',
  recipient: party('user', 'Awa Ndiaye', 'Awa Ndiaye', ['Bonapriso, Douala']),
  state: 'open',
  total: '140 091 FCFA',
  totals: [
    ['Sous-total', '117 500 FCFA'],
    ['TVA 19,25 %', '22 591 FCFA'],
  ],
  variables: {
    payment: 'Par Mobile Money ou à la caisse.',
    terms: 'Acompte de 30 % à l’admission.',
  },
}

export const quote: DocumentData = {
  ...invoice,
  number: 'DEV-000007',
  paymentUrl: undefined,
  validUntil: '14 février 2027',
}

const THEMES = [
  ['aurora', 'React PDF'],
  ['orion', 'React PDF'],
  ['citrine', 'Typst'],
  ['onyx', 'Typst'],
] as const

const frame = (theme: string, kind: string, label: string) =>
  `<figure><iframe src="/gabarits/${theme}-${kind}.pdf#toolbar=0&view=Fit" title="${label} ${theme}" loading="lazy"></iframe><figcaption><a href="/gabarits/${theme}-${kind}.pdf">${label}</a></figcaption></figure>`

export const gallery = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Gabarits</title>
<style>body{font:14px/1.5 system-ui,sans-serif;color:#141b18;margin:32px auto;max-width:960px;padding:0 20px}h2{font-size:18px;margin:40px 0 12px;text-transform:capitalize}h2 small{color:#59635f;font-weight:400;text-transform:none}div{display:grid;gap:20px;grid-template-columns:repeat(auto-fit,minmax(320px,1fr))}figure{margin:0}iframe{aspect-ratio:210/297;border:1px solid #e3e8e6;width:100%}a{color:inherit}</style>
<h1>Gabarits des documents</h1>
${THEMES.map(([theme, engine]) => `<h2>${theme} <small>· ${engine}</small></h2><div>${frame(theme, 'invoice', 'Facture')}${frame(theme, 'quote', 'Devis')}</div>`).join('')}
</html>`
