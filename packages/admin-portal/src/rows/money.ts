/** Factures, devis, encaissements, remboursements et paiements, au format des écrans. */
import { z } from 'zod'
import type { Reading, Row } from '../context.js'
import { major, read, readAll, ref } from '../context.js'

const INVOICE_STATE = {
  discarded: 'Abandonnée',
  draft: 'Brouillon',
  open: 'Ouverte',
  replaced: 'Remplacée',
  settled: 'Réglée',
  void: 'Annulée',
} as const
const QUOTE_STATE = {
  cancelled: 'Annulé',
  converted: 'Converti',
  discarded: 'Abandonné',
  draft: 'Brouillon',
  open: 'Ouvert',
} as const
const PAYMENT_STATE = {
  failed: 'Échoué',
  initiated: 'Initié',
  processing: 'En cours',
  succeeded: 'Réussi',
  expired: 'Expiré',
} as const
export const REFUND_METHOD = {
  bank: 'Virement',
  cash: 'Espèces',
  mobile_money: 'Mobile Money',
  other: 'Autre',
} as const

const METHOD_NAME: Readonly<Record<string, string>> = {
  manual: 'Virement',
  mobile_money: 'Mobile Money',
}
const methodName = (method: string | undefined): string =>
  method === undefined ? '' : (METHOD_NAME[method] ?? method)

const party = z.object({ ref })
const lines = z.array(
  z.object({
    description: z.string(),
    quantity: z.number(),
    totalMinor: z.number(),
    unitAmountMinor: z.number(),
  }),
)
const invoice = z.object({
  creditedMinor: z.number(),
  currency: z.string(),
  debitedMinor: z.number(),
  discountMinor: z.number(),
  dueMinor: z.number(),
  dueOn: z.string().nullable(),
  grossMinor: z.number(),
  invoiceId: z.string(),
  issuer: party,
  netMinor: z.number(),
  number: z.string().nullable(),
  overpaidMinor: z.number(),
  paidMinor: z.number(),
  recipient: party,
  status: z.enum(Object.keys(INVOICE_STATE) as [keyof typeof INVOICE_STATE]),
  taxMinor: z.number(),
  totalMinor: z.number(),
})
const quote = z.object({
  currency: z.string(),
  discountMinor: z.number(),
  grossMinor: z.number(),
  netMinor: z.number(),
  number: z.string().nullable(),
  quoteId: z.string(),
  recipient: party,
  status: z.enum(Object.keys(QUOTE_STATE) as [keyof typeof QUOTE_STATE]),
  taxMinor: z.number(),
  totalMinor: z.number(),
  validUntil: z.string().nullable(),
})
const settlement = z.object({
  allocations: z.array(z.object({ amountMinor: z.number(), invoiceId: z.string() })),
  amountMinor: z.number(),
  availableMinor: z.number(),
  currency: z.string(),
  kind: z.enum(['advance', 'payment']),
  number: z.string().nullable(),
  paymentId: z.string(),
  receivedAt: z.string(),
  recipient: ref,
  settlementId: z.string(),
})
const refund = z.object({
  amountMinor: z.number(),
  currency: z.string(),
  invoiceId: z.string().nullable(),
  method: z.enum(['cash', 'mobile_money', 'bank', 'other']),
  number: z.string(),
  reason: z.string(),
  recipient: ref,
  reference: z.string().nullable(),
  refundedAt: z.string(),
  refundId: z.string(),
  settlementId: z.string().nullable(),
})
const payment = z.object({
  amountMinor: z.number(),
  createdAt: z.string(),
  currency: z.string(),
  id: z.string(),
  payer: ref,
  status: z.enum(['initiated', 'processing', 'succeeded', 'failed']),
  target: ref,
})
const attempts = z.object({
  attempts: z.array(
    z.object({
      createdAt: z.string(),
      history: z.array(z.object({ at: z.string(), status: z.string() })),
      id: z.string(),
      method: z.string().nullable(),
      provider: z.string(),
      reference: z.string().nullable(),
      status: z.enum(Object.keys(PAYMENT_STATE) as [keyof typeof PAYMENT_STATE]),
    }),
  ),
})

const linesOf = (found: z.output<typeof lines>, currency: string) =>
  found.map((line) => ({
    Description: line.description,
    Quantité: line.quantity,
    'Prix unitaire': major(line.unitAmountMinor, currency),
    Total: major(line.totalMinor, currency),
  }))

const paged =
  <Item>(reading: Reading, operation: string, item: z.ZodType<Item>) =>
  async (input: { limit: number; offset: number }) =>
    await read(reading, operation, input, z.array(item))

export const invoicesOf = async (reading: Reading): Promise<readonly Row[]> => {
  const found = await readAll(paged(reading, 'invoicing.list', invoice))
  return await Promise.all(
    found.map(async (one) => {
      const view = await read(
        reading,
        'invoicing.get',
        { invoiceId: one.invoiceId },
        z.object({ lines }),
      )
      const amount = (value: number): number => major(value, one.currency)
      return {
        Facture: one.number ?? 'Brouillon',
        Client: reading.nameOf(one.recipient.ref),
        Total: amount(one.totalMinor),
        Devise: one.currency,
        Échéance: one.dueOn ?? '',
        État: INVOICE_STATE[one.status],
        Émetteur: reading.nameOf(one.issuer.ref),
        Brut: amount(one.grossMinor),
        Remises: amount(one.discountMinor),
        Net: amount(one.netMinor),
        Taxes: amount(one.taxMinor),
        Payé: amount(one.paidMinor),
        Avoirs: amount(one.creditedMinor),
        Débits: amount(one.debitedMinor),
        'Reste dû': amount(one.dueMinor),
        'Trop-perçu': amount(one.overpaidMinor),
        Lignes: linesOf(view?.lines ?? [], one.currency),
        _: { id: one.invoiceId, ref: one.recipient.ref },
      }
    }),
  )
}

export const quotesOf = async (reading: Reading): Promise<readonly Row[]> => {
  const found = await readAll(paged(reading, 'invoicing.listQuotes', quote))
  return await Promise.all(
    found.map(async (one) => {
      const view = await read(
        reading,
        'invoicing.getQuote',
        { quoteId: one.quoteId },
        z.object({ lines }),
      )
      const amount = (value: number): number => major(value, one.currency)
      return {
        Devis: one.number ?? 'Brouillon',
        Client: reading.nameOf(one.recipient.ref),
        Total: amount(one.totalMinor),
        Devise: one.currency,
        Validité: one.validUntil ?? '',
        État: QUOTE_STATE[one.status],
        Brut: amount(one.grossMinor),
        Remises: amount(one.discountMinor),
        Net: amount(one.netMinor),
        Taxes: amount(one.taxMinor),
        Lignes: linesOf(view?.lines ?? [], one.currency),
        _: { id: one.quoteId, ref: one.recipient.ref },
      }
    }),
  )
}

export const settlementsOf = async (
  reading: Reading,
  numbers: ReadonlyMap<string, string>,
): Promise<readonly Row[]> => {
  const found = await readAll(paged(reading, 'invoicing.listSettlements', settlement))
  return found.map((one) => ({
    Reçu: one.number ?? one.settlementId.slice(-8),
    Client: reading.nameOf(one.recipient),
    Genre: one.kind === 'advance' ? 'Avance' : 'Paiement',
    Montant: major(one.amountMinor, one.currency),
    Disponible: major(one.availableMinor, one.currency),
    Devise: one.currency,
    Date: one.receivedAt.slice(0, 10),
    Affectations: one.allocations.map((part) => ({
      Facture: numbers.get(part.invoiceId) ?? part.invoiceId,
      Montant: major(part.amountMinor, one.currency),
    })),
    _: { id: one.settlementId, paymentId: one.paymentId, ref: one.recipient },
  }))
}

export const refundsOf = async (
  reading: Reading,
  numbers: ReadonlyMap<string, string>,
): Promise<readonly Row[]> => {
  const found = await readAll(paged(reading, 'invoicing.listRefunds', refund))
  return found.map((one) => ({
    Numéro: one.number,
    Client: reading.nameOf(one.recipient),
    Montant: major(one.amountMinor, one.currency),
    Devise: one.currency,
    'Moyen de remboursement': REFUND_METHOD[one.method],
    Motif: one.reason,
    Référence: one.reference ?? undefined,
    Date: one.refundedAt.slice(0, 10),
    Source: (one.invoiceId ? numbers.get(one.invoiceId) : undefined) ?? one.settlementId?.slice(-8),
    _: { id: one.refundId, ref: one.recipient },
  }))
}

export const paymentsOf = async (
  reading: Reading,
  numbers: ReadonlyMap<string, string>,
): Promise<readonly Row[]> => {
  const found = await readAll(paged(reading, 'payments.list', payment))
  return await Promise.all(
    found.map(async (one) => {
      const detail = await read(reading, 'payments.get', { paymentId: one.id }, attempts)
      const tries = detail?.attempts ?? []
      const last = tries.at(-1)
      const deciding = tries.find(
        ({ provider, status }) => status === 'processing' && provider === 'manual',
      )
      return {
        Client: reading.nameOf(one.payer),
        Montant: major(one.amountMinor, one.currency),
        Devise: one.currency,
        Moyen: methodName(last?.method ?? last?.provider),
        Référence: last?.reference ?? one.id.slice(-8),
        Date: one.createdAt.slice(0, 10),
        État: PAYMENT_STATE[one.status],
        Déclaration: deciding ? 'Déclaré' : undefined,
        Objet: numbers.get(one.target.id) ?? one.target.id,
        Paiement: `PAY-${one.id.slice(-8)}`,
        Tentatives: tries.map((attempt) => ({
          Prestataire: attempt.provider,
          Moyen: methodName(attempt.method ?? attempt.provider),
          Référence: attempt.reference ?? '',
          État: PAYMENT_STATE[attempt.status],
          Date: attempt.createdAt.slice(0, 10),
          Historique: attempt.history.map(({ at, status }) => ({
            Date: at.slice(0, 10),
            État: PAYMENT_STATE[status as keyof typeof PAYMENT_STATE] ?? status,
          })),
        })),
        _: { attemptId: deciding?.id, id: one.id, ref: one.payer },
      }
    }),
  )
}

const adjustment = z.object({
  adjustmentId: z.string(),
  invoiceId: z.string(),
  issuedAt: z.string(),
  kind: z.enum(['credit', 'debit']),
  number: z.string(),
  reason: z.string(),
  totalMinor: z.number(),
})
const session = z.object({
  amountMinor: z.number(),
  cancelledAt: z.string().nullable(),
  createdAt: z.string(),
  currency: z.string(),
  expiresAt: z.string(),
  partial: z.boolean(),
  payer: ref,
  sessionId: z.string(),
  target: ref,
})

/** `invoices` : la devise et le numéro d'une facture, derrière son identifiant. */
export const adjustmentsOf = async (
  reading: Reading,
  invoices: ReadonlyMap<string, Row>,
): Promise<readonly Row[]> => {
  const found = await readAll(paged(reading, 'invoicing.listAdjustments', adjustment))
  return found.map((one) => {
    const billed = invoices.get(one.invoiceId)
    const currency = String(billed?.Devise ?? 'XAF')
    return {
      Numéro: one.number,
      Genre: one.kind === 'credit' ? 'Avoir' : 'Débit',
      Facture: String(billed?.Facture ?? one.invoiceId),
      Total: major(one.totalMinor, currency),
      Devise: currency,
      Motif: one.reason,
      Date: one.issuedAt.slice(0, 10),
      _: { id: one.adjustmentId },
    }
  })
}

export const sessionsOf = async (
  reading: Reading,
  numbers: ReadonlyMap<string, string>,
): Promise<readonly Row[]> => {
  const found = await readAll(paged(reading, 'checkout.listSessions', session))
  return found.map((one) => ({
    Lien: `L-${one.sessionId.slice(-6)}`,
    Client: reading.nameOf(one.payer),
    Objet: numbers.get(one.target.id) ?? one.target.id,
    Montant: major(one.amountMinor, one.currency),
    Devise: one.currency,
    Expiration: one.expiresAt.slice(0, 10),
    Création: one.createdAt.slice(0, 10),
    Partiel: one.partial ? 'Oui' : 'Non',
    Annulation: one.cancelledAt?.slice(0, 10),
    _: { id: one.sessionId },
  }))
}

const FAMILY = { bank: 'Banque', card: 'Carte', cash: 'Espèces', mobile_money: 'Mobile money' }

const listedMethod = z.object({
  badge: z.string().optional(),
  country: z.string().optional(),
  currencies: z.array(z.string()).nullable(),
  excludedCurrencies: z.array(z.string()).optional(),
  family: z.enum(['bank', 'card', 'cash', 'mobile_money']).optional(),
  label: z.string(),
  logo: z.string().optional(),
  maxMinor: z.number().optional(),
  method: z.string().optional(),
  minMinor: z.number().optional(),
  provider: z.string(),
})

const devises = ({ currencies, excludedCurrencies }: z.output<typeof listedMethod>): string => {
  if (currencies) {
    return currencies.join(', ')
  }
  return excludedCurrencies ? `Toutes sauf ${excludedCurrencies.join(', ')}` : 'Toutes'
}

/** Les limites sont dans la plus petite unité : on ne les écrit qu'avec une seule devise. */
const limites = ({ currencies, maxMinor, minMinor }: z.output<typeof listedMethod>) => {
  const [currency, other] = currencies ?? []
  if (!(currency && !other && (minMinor ?? maxMinor))) {
    return
  }
  const written = (amount: number) => major(amount, currency).toLocaleString('fr-FR')
  return [
    minMinor && `dès ${written(minMinor)}`,
    maxMinor && `jusqu’à ${written(maxMinor)}`,
    currency,
  ]
    .filter(Boolean)
    .join(' ')
}

export const methodsOf = async (reading: Reading): Promise<readonly Row[]> => {
  const found = await read(reading, 'payments.listMethods', {}, z.array(listedMethod))
  return (found ?? []).map((one) => {
    const amounts = limites(one)
    return {
      Nom: one.badge ? `${one.label} · ${one.badge}` : one.label,
      ...(one.family && { Catégorie: FAMILY[one.family] }),
      Devises: devises(one),
      ...(amounts && { Montants: amounts }),
      ...(one.country && { Pays: one.country }),
      Prestataire: one.provider,
      _: { family: one.family, id: `${one.provider}/${one.method ?? ''}`, logo: one.logo },
    }
  })
}
