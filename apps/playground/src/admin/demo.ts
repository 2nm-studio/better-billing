// Le portail d'administration de la démonstration, côté serveur : sa base repart à chaque
// démarrage, et tout visiteur y est l'équipe. Une vraie application reconnaît la personne.
Object.assign(globalThis, { location: { origin: 'http://127.0.0.1:6050' } })

const { billing } = await import('../invoicing/billing.js')
const { stay } = await import('../invoicing/stay.js')

billing.$authorize(({ caller }) => caller.id === 'sam')

const issued = await billing.invoicing.issue({ ...stay, idempotencyKey: crypto.randomUUID() })
await billing.payments.manual.declare({
  amountMinor: 10_000,
  currency: 'XAF',
  payer: { id: 'p-42', type: 'patient' },
  reference: 'VIR-2026-041',
  target: { id: issued.invoiceId, type: 'invoice' },
})

export const answer = async (request: Request): Promise<Response> =>
  await billing.$handler(request, { caller: { id: 'sam', type: 'user' } })
