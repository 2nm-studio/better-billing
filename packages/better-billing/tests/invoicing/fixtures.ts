export const vat = { code: 'vat', label: 'TVA', rateBp: 1925 }

export const chambre = {
  description: 'Chambre, nuit',
  discount: { rateBp: 1000 },
  quantity: 2,
  taxes: [vat],
  unitAmountMinor: 15_000,
}

export const analyses = {
  description: 'Analyses',
  quantity: 1,
  taxes: [vat],
  unitAmountMinor: 10_000,
}
