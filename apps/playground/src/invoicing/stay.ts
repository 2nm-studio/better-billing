const awa = { details: { emails: [{ address: 'awa@example.com' }], name: 'Awa Ndiaye' } }

/** Le séjour facturé à Awa dans la démonstration. */
export const stay = {
  lines: [{ description: 'Chambre, nuit', quantity: 2, unitAmountMinor: 15_000 }],
  recipient: { ...awa, ref: { id: 'p-42', type: 'patient' } },
}
