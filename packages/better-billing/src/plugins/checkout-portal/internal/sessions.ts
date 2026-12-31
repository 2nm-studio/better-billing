/** Créer, lire et payer une session. */

import { z } from 'zod'
import type { Context, QueryContext, Ref, Row } from '../../../core/index.js'
import { BillingError } from '../../../core/index.js'
import { getBrand } from '../../branding/contract/index.js'
import type { getDocument, produceDocument } from '../../invoicing/contract/index.js'
import { get as getInvoice, settlementOfPayment } from '../../invoicing/contract/index.js'
import { listOptions, listPayments, startAttempt } from '../../payments/contract/index.js'
import type { PartialPayment, pay as payOperation, SessionView } from '../contract/index.js'
import { sessions } from '../repository/tables.js'
import { acceptsAmount, nextAmount } from './amounts.js'
import { hashToken, newToken } from './token.js'

export const SESSION = 'checkout-session'

type Session = Row<(typeof sessions)['fields']>

export interface Payable {
  readonly amountMinor: number
  readonly currency: string
  readonly description?: string | undefined
  /** Absent : la session tient lieu de payeur. */
  readonly payer?: Ref | undefined
}

/** Un type de cible que checkout sait lire. */
export interface PayableType {
  readonly get: (id: string) => Payable | null | undefined | Promise<Payable | null | undefined>
  /** Par langue : `{ fr: 'Commande' }`. */
  readonly label: Readonly<Record<string, string>>
}

export type Payables = Readonly<Record<string, PayableType>>

export interface Asked {
  readonly expiresInDays: number
  readonly partial?: PartialPayment | undefined
  readonly returnUrl?: string | undefined
  readonly target: Ref
}
type Paying = ReturnType<(typeof payOperation.input)['parse']>

type Option = SessionView['options'][number]
/** Ordonner, renommer ou masquer les boutons proposés. */
export type ArrangeOptions = (options: readonly Option[]) => readonly Option[]

export type Needs = typeof listOptions | typeof listPayments | typeof startAttempt
export type Uses =
  | typeof getBrand
  | typeof getDocument
  | typeof getInvoice
  | typeof produceDocument
  | typeof settlementOfPayment

export type Reading = QueryContext<Needs, Uses>
type Writing = Context<Needs, Uses>

const DAY = 86_400_000
const PAGE = 100
const TRAILING_SLASH = /\/$/u
const EDGE_SLASHES = /^\/+|\/+$/gu

export const refusal = (code: string, detail: string): BillingError =>
  new BillingError(code, `${code}: ${detail}`)

export const find = async (ctx: Reading, sessionId: string): Promise<Session> => {
  const found = await ctx.db.find(sessions, { id: sessionId })
  if (!found) {
    throw refusal('SESSION_UNKNOWN', sessionId)
  }
  return found
}

const targetOf = ({ targetId, targetType }: Session) => ({ id: targetId, type: targetType })
/** Sans payeur déclaré, la session tient lieu de payeur. */
const payerOf = ({ id, payerId, payerType }: Session) => ({
  id: payerType === SESSION ? id : payerId,
  type: payerType,
})

/** La facture visée, quand `invoicing` est là. */
const invoiceOf = async (ctx: Reading, target: { id: string; type: string }) =>
  target.type === 'invoice' ? await ctx.use(getInvoice)?.({ invoiceId: target.id }) : undefined

const checkPlan = (partial: PartialPayment | undefined, amountMinor: number): void => {
  if (partial?.mode !== 'installments') {
    return
  }
  const total = partial.amountsMinor.reduce((sum, value) => sum + value, 0)
  if (total !== amountMinor) {
    throw refusal('INSTALLMENTS_MISMATCH', `${total} is not ${amountMinor}`)
  }
}

const payableOf = z.object({
  amountMinor: z.number().int().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/u),
  description: z.string().optional(),
  payer: z.object({ id: z.string().min(1), type: z.string().min(1) }).optional(),
})

const invoiceItem = async (ctx: Reading, id: string) => {
  const read = ctx.use(getInvoice)
  if (!read) {
    throw refusal('PAYABLE_UNKNOWN', 'invoice: invoicing is not installed')
  }
  const invoice = await read({ invoiceId: id })
  if (invoice.status !== 'open') {
    throw refusal('INVOICE_NOT_PAYABLE', `the invoice is ${invoice.status}`)
  }
  return {
    amountMinor: invoice.dueMinor,
    currency: invoice.currency,
    description: undefined,
    payer: invoice.recipient.ref,
  }
}

/** Le montant vient toujours d'ici : la facture, ou la fonction de l'application. */
export const itemOf = async (ctx: Reading, payables: Payables, target: Ref) => {
  if (target.type === 'invoice') {
    return { ...(await invoiceItem(ctx, target.id)), ...target }
  }
  const declared = Object.hasOwn(payables, target.type) ? payables[target.type] : undefined
  if (!declared) {
    throw refusal('PAYABLE_UNKNOWN', target.type)
  }
  const found = await declared.get(target.id)
  if (!found) {
    throw refusal('TARGET_NOT_FOUND', `${target.type}/${target.id}`)
  }
  return { ...payableOf.parse(found), ...target }
}

export interface Where {
  /** Votre page ; absente, celle de Billing. */
  readonly page?: string | undefined
  readonly publicUrl?: string | undefined
}

const addressOfPage = (ctx: Reading, { page, publicUrl }: Where): string => {
  const domain = (publicUrl ?? ctx.publicUrl)?.replace(TRAILING_SLASH, '')
  if (!domain) {
    throw refusal('PUBLIC_URL_MISSING', 'give publicUrl to createBilling or to checkout')
  }
  return `${domain}/${(page ?? ctx.mount.path).replace(EDGE_SLASHES, '')}`
}

export const createSession = async (ctx: Writing, payables: Payables, asked: Asked) => {
  const item = await itemOf(ctx, payables, asked.target)
  checkPlan(asked.partial, item.amountMinor)
  const token = newToken()
  const tokenHash = await hashToken(token)
  const now = ctx.now()
  const created = await ctx.transaction(
    async (tx) =>
      await tx.create(sessions, {
        amountMinor: item.amountMinor,
        createdAt: now.toISOString(),
        currency: item.currency,
        expiresAt: new Date(now.getTime() + asked.expiresInDays * DAY).toISOString(),
        ...(asked.partial && { partial: asked.partial }),
        payerId: item.payer?.id ?? '-',
        payerType: item.payer?.type ?? SESSION,
        ...(asked.returnUrl && { returnUrl: asked.returnUrl }),
        targetId: asked.target.id,
        targetType: asked.target.type,
        tokenHash,
      }),
  )
  return { sessionId: created.id, token }
}

export const createHosted = async (
  ctx: Writing,
  { payables, where }: { readonly payables: Payables; readonly where: Where },
  asked: Asked,
) => {
  const address = addressOfPage(ctx, where)
  const { sessionId, token } = await createSession(ctx, payables, asked)
  return { sessionId, url: `${address}/${token}` }
}

export const resolveToken = async (ctx: Reading, token: string) => {
  const found = await ctx.db.find(sessions, { tokenHash: await hashToken(token) })
  return found ? { sessionId: found.id } : null
}

export const cancelSession = async (ctx: Writing, sessionId: string) => {
  await find(ctx, sessionId)
  await ctx.transaction(async (tx) => {
    await tx.updateMany(sessions, {
      set: { cancelledAt: ctx.now().toISOString() },
      where: { id: sessionId },
    })
  })
  return { sessionId }
}

/** Un autre lien pour la même session : seule l'empreinte change, l'ancien ne répond plus. */
export const renewSession = async (ctx: Writing, where: Where, sessionId: string) => {
  const address = addressOfPage(ctx, where)
  const found = await find(ctx, sessionId)
  if (found.cancelledAt || found.expiresAt <= ctx.now().toISOString()) {
    throw refusal('SESSION_CLOSED', sessionId)
  }
  const token = newToken()
  const tokenHash = await hashToken(token)
  await ctx.transaction(async (tx) => {
    await tx.updateMany(sessions, { set: { tokenHash }, where: { id: sessionId } })
  })
  return { sessionId, url: `${address}/${token}` }
}

/** Les paiements de la cible depuis l'ouverture de la session, guichet compris. */
const paymentsOf = async (ctx: Reading, found: Session) =>
  await ctx.use(listPayments)({ limit: PAGE, target: targetOf(found) })

const paymentsSince = (found: Session, all: Awaited<ReturnType<typeof paymentsOf>>) =>
  all
    .filter(
      ({ createdAt, currency }) => createdAt >= found.createdAt && currency === found.currency,
    )
    .reverse()

/** Le reste dû, borné par la facture : elle peut avoir été réglée ailleurs. */
const situationOf = async (ctx: Reading, found: Session) => {
  const [all, invoice] = await Promise.all([
    paymentsOf(ctx, found),
    invoiceOf(ctx, targetOf(found)),
  ])
  const listed = paymentsSince(found, all)
  const paid = listed
    .filter(({ status }) => status === 'succeeded')
    .reduce((sum, { amountMinor }) => sum + amountMinor, 0)
  let due = Math.max(0, found.amountMinor - paid)
  if (invoice) {
    due = invoice.status === 'open' ? Math.min(due, invoice.dueMinor) : 0
  }
  // L'argent en vérification est déjà promis, même envoyé par un autre lien.
  const pending = all
    .filter(({ currency, status }) => status === 'processing' && currency === found.currency)
    .reduce((sum, { amountMinor }) => sum + amountMinor, 0)
  const payable = Math.max(0, due - pending)
  const partial = found.partial ?? null
  const next = payable > 0 ? nextAmount(partial, { due: payable, paid: paid + pending }) : 0
  return { due, invoice, listed, next, paid, partial, payable, pending }
}

const stateOf = (
  now: Date,
  found: Session,
  { due, paid, payable, pending }: Awaited<ReturnType<typeof situationOf>>,
): SessionView['state'] => {
  if (due === 0) {
    return 'paid'
  }
  // Un paiement en vérification ne disparaît pas sous les yeux du payeur.
  const closed = Boolean(found.cancelledAt) || now.toISOString() >= found.expiresAt
  if (pending > 0 && (payable === 0 || closed)) {
    return 'processing'
  }
  if (found.cancelledAt) {
    return 'cancelled'
  }
  if (now.toISOString() >= found.expiresAt) {
    return 'expired'
  }
  return paid > 0 ? 'partially_paid' : 'open'
}

const PAYABLE: readonly SessionView['state'][] = ['open', 'partially_paid']

const receiptOf = async (ctx: Reading, paymentId: string) => {
  const settlement = await ctx.use(settlementOfPayment)?.({ paymentId })
  return settlement ? { number: settlement.number, settlementId: settlement.settlementId } : null
}

/** Les essais jamais aboutis ne sont pas montrés. */
const shownPayments = async (ctx: Reading, listed: Awaited<ReturnType<typeof paymentsSince>>) =>
  await Promise.all(
    listed
      .filter(({ status }) => status === 'processing' || status === 'succeeded')
      .map(async ({ amountMinor, decidedAt, id, status }) => ({
        amountMinor,
        decidedAt: decidedAt ?? null,
        paymentId: id,
        receipt: status === 'succeeded' ? await receiptOf(ctx, id) : null,
        status,
      })),
  )

export const view = async (
  ctx: Reading,
  sessionId: string,
  { arrange }: { readonly arrange: ArrangeOptions },
): Promise<SessionView> => {
  const found = await find(ctx, sessionId)
  const situation = await situationOf(ctx, found)
  const { due, invoice, next, paid, partial, payable, pending } = situation
  const state = stateOf(ctx.now(), found, situation)
  const declared = await ctx.use(getBrand)?.({
    payer: payerOf(found),
    portal: 'checkout',
    target: targetOf(found),
  })
  return {
    amountMinor: found.amountMinor,
    brand: declared ?? null,
    currency: found.currency,
    dueMinor: due,
    expiresAt: found.expiresAt,
    invoice: invoice
      ? { invoiceId: invoice.invoiceId, number: invoice.number, totalMinor: invoice.totalMinor }
      : null,
    nextMinor: next,
    options: PAYABLE.includes(state)
      ? [
          ...arrange(
            await ctx.use(listOptions)({
              // Montant libre : la page propose tout le reste, les consignes disent la même somme.
              amountMinor: partial?.mode === 'free' ? payable : next,
              currency: found.currency,
            }),
          ),
        ]
      : [],
    paidMinor: paid,
    partial,
    payableMinor: payable,
    pendingMinor: pending,
    payments: await shownPayments(ctx, situation.listed),
    returnUrl: found.returnUrl ?? null,
    state,
  }
}

export const pay = async (ctx: Writing, { amountMinor, sessionId, ...chosen }: Paying) => {
  const found = await find(ctx, sessionId)
  const situation = await situationOf(ctx, found)
  const state = stateOf(ctx.now(), found, situation)
  if (!PAYABLE.includes(state)) {
    throw refusal('SESSION_CLOSED', state)
  }
  const { next, partial, payable } = situation
  if (!acceptsAmount(partial, amountMinor, { due: payable, next })) {
    throw refusal('AMOUNT_REFUSED', `${amountMinor}: expected ${next}, at most ${payable}`)
  }
  return await ctx.use(startAttempt)({
    ...chosen,
    // Permis : le montant est borné à ce qui reste hors vérification.
    alongside: true,
    amountMinor,
    currency: found.currency,
    payer: payerOf(found),
    target: targetOf(found),
  })
}

/** Un document n'est rendu que s'il appartient à la session. */
export const documentOfSession = async (
  ctx: Reading,
  { id, sessionId, type }: { id: string; sessionId: string; type: 'invoice' | 'receipt' },
) => {
  const found = await find(ctx, sessionId)
  const owned =
    type === 'invoice'
      ? found.targetType === 'invoice' && found.targetId === id
      : (await shownPayments(ctx, paymentsSince(found, await paymentsOf(ctx, found)))).some(
          ({ receipt }) => receipt?.settlementId === id,
        )
  if (!owned) {
    throw refusal('DOCUMENT_NOT_IN_SESSION', `${type}/${id}`)
  }
  return { id, type }
}

/** Ce que l'équipe voit des liens : jamais le jeton. */
export const listSessions = async (
  ctx: Reading,
  { limit, offset }: { readonly limit: number; readonly offset: number },
) => {
  const found = await ctx.db.list(sessions, {
    limit,
    offset,
    sortBy: { direction: 'desc', field: 'createdAt' },
  })
  return found.map((row) => ({
    amountMinor: row.amountMinor,
    cancelledAt: row.cancelledAt ?? null,
    createdAt: row.createdAt,
    currency: row.currency,
    expiresAt: row.expiresAt,
    partial: Boolean(row.partial),
    payer: payerOf(row),
    sessionId: row.id,
    target: targetOf(row),
  }))
}
