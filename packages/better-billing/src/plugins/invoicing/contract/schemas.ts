import { z } from 'zod'
import { profileFields } from '../../directory/contract/index.js'

const MAX_TEXT = 255
export const MAX_LINES = 200
const MAX_TAXES = 5
const FULL_RATE = 10_000

export const Text = z.string().trim().min(1).max(MAX_TEXT)
export const Currency = z.string().regex(/^[A-Z]{3}$/u)
export const Amount = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
const Rate = z.number().int().min(0).max(FULL_RATE)

export const RefSchema = z.object({ id: Text, type: Text })

/** La fiche figée sur un document : les champs de l'annuaire, et les vôtres en plus. */
export const Details = z
  .looseObject(profileFields)
  .refine((given) => given.name || given.firstName || given.lastName, {
    message: 'say name, or firstName and lastName',
  })

export const TaxDefinition = z.object({ label: Text, rateBp: Rate })

export const DiscountSchema = z.union([
  z.strictObject({ label: Text.optional(), rateBp: Rate }),
  z.strictObject({ amountMinor: Amount, label: Text.optional() }),
])

const TaxCodes = z.array(Text).max(MAX_TAXES)

export const LineInput = z.object({
  description: Text,
  discount: DiscountSchema.optional(),
  quantity: z.number().int().positive().max(2_147_483_647),
  source: RefSchema.optional(),
  /** Absentes : les taxes par défaut. Vide : la ligne est exonérée. */
  taxes: TaxCodes.optional(),
  unitAmountMinor: Amount,
})

export const DocumentInput = z.object({
  context: RefSchema.optional(),
  currency: Currency.optional(),
  discount: DiscountSchema.optional(),
  dueOn: z.iso.date().optional(),
  issuer: z.object({ details: Details.optional(), ref: RefSchema.optional() }).optional(),
  lines: z.array(LineInput).min(1).max(MAX_LINES),
  recipient: z.object({ details: Details.optional(), ref: RefSchema }),
  taxes: TaxCodes.optional(),
})

export const AppliedTax = z.object({
  amountMinor: Amount,
  baseMinor: Amount,
  code: Text,
  label: Text,
  rateBp: Rate,
  scope: z.enum(['document', 'line']),
})

export const LineView = z.object({
  description: Text,
  discount: DiscountSchema.nullable(),
  discountMinor: Amount,
  dueMinor: Amount,
  grossMinor: Amount,
  netMinor: Amount,
  quantity: z.number().int(),
  sharedDiscountMinor: Amount,
  source: RefSchema.nullable(),
  taxes: z.array(AppliedTax),
  taxMinor: Amount,
  totalMinor: Amount,
  unitAmountMinor: Amount,
})

export const InvoiceStatus = z.enum(['discarded', 'draft', 'open', 'replaced', 'settled', 'void'])

export const QuoteStatus = z.enum(['cancelled', 'converted', 'discarded', 'draft', 'open'])

export const QuoteInput = DocumentInput.omit({ dueOn: true }).extend({
  validUntil: z.iso.date().optional(),
})

const Party = z.object({ details: Details.nullable(), ref: RefSchema })

export const InvoiceSummary = z.object({
  context: RefSchema.nullable(),
  creditedMinor: Amount,
  currency: Currency,
  debitedMinor: Amount,
  discount: DiscountSchema.nullable(),
  discountMinor: Amount,
  dueMinor: Amount,
  dueOn: z.string().nullable(),
  grossMinor: Amount,
  invoiceId: Text,
  issuedAt: z.string().nullable(),
  issuer: Party,
  netMinor: Amount,
  number: z.string().nullable(),
  overpaidMinor: Amount,
  paidMinor: Amount,
  recipient: Party,
  replacedById: z.string().nullable(),
  status: InvoiceStatus,
  taxMinor: Amount,
  totalMinor: Amount,
})

export const InvoiceView = InvoiceSummary.extend({ lines: z.array(LineView) })

export const AdjustmentInput = z.object({
  idempotencyKey: Text,
  invoiceId: Text,
  lines: z.array(LineInput).min(1).max(MAX_LINES),
  reason: Text,
})

export const AdjustmentView = z.object({
  adjustmentId: Text,
  currency: Currency,
  discountMinor: Amount,
  grossMinor: Amount,
  invoiceId: Text,
  issuedAt: Text,
  kind: z.enum(['credit', 'debit']),
  lines: z.array(LineView.omit({ dueMinor: true })),
  netMinor: Amount,
  number: Text,
  reason: Text,
  taxMinor: Amount,
  totalMinor: Amount,
})

export const QuoteSummary = z.object({
  context: RefSchema.nullable(),
  currency: Currency,
  discount: DiscountSchema.nullable(),
  discountMinor: Amount,
  grossMinor: Amount,
  invoiceId: z.string().nullable(),
  issuedAt: z.string().nullable(),
  issuer: Party,
  netMinor: Amount,
  number: z.string().nullable(),
  quoteId: Text,
  recipient: Party,
  status: QuoteStatus,
  taxMinor: Amount,
  totalMinor: Amount,
  validUntil: z.string().nullable(),
})

export const QuoteView = QuoteSummary.extend({ lines: z.array(LineView.omit({ dueMinor: true })) })

export const ReceivablesQuery = z.object({
  currency: Currency.optional(),
  limit: z.number().int().positive().max(100),
  offset: z.number().int().min(0).optional(),
  recipient: RefSchema.optional(),
})

export const Receivables = z.array(
  z.object({ currency: Currency, dueMinor: Amount, invoices: Amount, recipient: RefSchema }),
)

const Money = {
  /** Absent : lu dans `payments`, quand il est installé. */
  amountMinor: Amount.min(1).optional(),
  currency: Currency.optional(),
  idempotencyKey: Text,
  paymentId: Text,
}

export const PaymentInput = z.object({ ...Money, invoiceId: Text })

export const AdvanceInput = z.object({
  ...Money,
  context: RefSchema.optional(),
  recipient: RefSchema,
})

export const SettlementKind = z.enum(['advance', 'payment'])

export const SettlementView = z.object({
  allocations: z.array(z.object({ amountMinor: Amount, invoiceId: Text })),
  amountMinor: Amount,
  availableMinor: Amount,
  context: RefSchema.nullable(),
  currency: Currency,
  kind: SettlementKind,
  /** `null` : aucun émetteur connu n'a pu signer de reçu. */
  number: Text.nullable(),
  paymentId: Text,
  receivedAt: Text,
  recipient: RefSchema,
  settlementId: Text,
})

export const DocumentKind = z.enum([
  'invoice',
  'quote',
  'receipt',
  'credit-note',
  'debit-note',
  'refund',
])

export const RefundMethod = z.enum(['cash', 'mobile_money', 'bank', 'other'])

export const RefundInput = z.object({
  amountMinor: Amount.min(1),
  currency: Text,
  idempotencyKey: Text,
  method: RefundMethod,
  reason: Text,
  reference: Text.optional(),
  /** D'où sort l'argent : le trop-perçu d'une facture, ou un encaissement. */
  source: z.union([z.strictObject({ invoiceId: Text }), z.strictObject({ settlementId: Text })]),
})

export const RefundView = z.object({
  amountMinor: z.number().int(),
  currency: Text,
  invoiceId: Text.nullable(),
  method: RefundMethod,
  number: Text,
  reason: Text,
  recipient: RefSchema,
  reference: Text.nullable(),
  refundedAt: Text,
  refundId: Text,
  settlementId: Text.nullable(),
})

export const DocumentQuery = z.object({
  id: Text,
  type: DocumentKind,
  /** Absente : la dernière. */
  version: z.number().int().positive().optional(),
})

export const DocumentOutput = z.object({
  base64: z.string().optional(),
  contentHash: Text,
  contentType: Text.optional(),
  fileHash: Text.optional(),
  fileName: Text.optional(),
  state: z.enum(['open', 'paid', 'voided']),
  status: z.enum(['pending', 'ready']),
  templateVersion: Text.optional(),
  version: z.number().int(),
})
