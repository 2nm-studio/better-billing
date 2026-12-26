/** Créer, lire et payer une session. */

import type { Context, QueryContext, Row } from '../../../core/index.js'
import { BillingError } from '../../../core/index.js'
import { getBrand } from '../../branding/contract/index.js'
import type { getDocument, produceDocument } from '../../invoicing/contract/index.js'
import { get as getInvoice, settlementOfPayment } from '../../invoicing/contract/index.js'
import { listOptions, listPayments, startAttempt } from '../../payments/contract/index.js'
import type {
  PartialPayment,
  pay as payOperation,
  SessionView,
  sessionInput,
} from '../contract/index.js'
import { sessions } from '../repository/tables.js'
import { acceptsAmount, nextAmount } from './amounts.js'
import { hashToken, newToken } from './token.js'

type Session = Row<(typeof sessions)['fields']>
type Asked = ReturnType<(typeof sessionInput)['parse']>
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
const payerOf = ({ payerId, payerType }: Session) => ({ id: payerId, type: payerType })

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

export interface Page {
  readonly page: string
  readonly publicUrl?: string | undefined
}

/** `mount.url` est le `publicUrl` de l'application suivi du chemin du plugin. */
const addressOfPage = ({ page, publicUrl }: Page, { path, url }: Reading['mount']): string => {
  const domain = publicUrl ?? url?.slice(0, -path.length)
  if (!domain) {
    throw refusal('PUBLIC_URL_MISSING', 'give publicUrl to createBilling or to checkout')
  }
  const own = page.replace(EDGE_SLASHES, '')
  return `${domain.replace(TRAILING_SLASH, '')}/${own}`
}

export const createSession = async (where: Page, ctx: Writing, asked: Asked) => {
  const address = addressOfPage(where, ctx.mount)
  const invoice = await invoiceOf(ctx, asked.target)
  if (invoice && invoice.status !== 'open') {
    throw refusal('INVOICE_NOT_PAYABLE', `the invoice is ${invoice.status}`)
  }
  const amountMinor = asked.amountMinor ?? invoice?.dueMinor
  const currency = asked.currency ?? invoice?.currency
  const payer = asked.payer ?? invoice?.recipient.ref
  if (!(amountMinor && currency && payer)) {
    throw refusal('SESSION_DETAILS_MISSING', 'give amountMinor, currency and payer')
  }
  if (invoice && (currency !== invoice.currency || amountMinor > invoice.dueMinor)) {
    throw refusal('AMOUNT_REFUSED', `the invoice asks ${invoice.dueMinor} ${invoice.currency}`)
  }
  checkPlan(asked.partial, amountMinor)
  const token = newToken()
  const tokenHash = await hashToken(token)
  const now = ctx.now()
  const created = await ctx.transaction(
    async (tx) =>
      await tx.create(sessions, {
        amountMinor,
        createdAt: now.toISOString(),
        currency,
        expiresAt: new Date(now.getTime() + asked.expiresInDays * DAY).toISOString(),
        ...(asked.partial && { partial: asked.partial }),
        payerId: payer.id,
        payerType: payer.type,
        ...(asked.returnUrl && { returnUrl: asked.returnUrl }),
        targetId: asked.target.id,
        targetType: asked.target.type,
        tokenHash,
      }),
  )
  return { sessionId: created.id, token, url: `${address}/${token}` }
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

/** Les paiements de la cible depuis l'ouverture de la session, guichet compris. */
const paymentsSince = async (ctx: Reading, found: Session) => {
  const listed = await ctx.use(listPayments)({ limit: PAGE, target: targetOf(found) })
  return listed
    .filter(
      ({ createdAt, currency }) => createdAt >= found.createdAt && currency === found.currency,
    )
    .reverse()
}

/** Le reste dû, borné par la facture : elle peut avoir été réglée ailleurs. */
const situationOf = async (ctx: Reading, found: Session) => {
  const [listed, invoice] = await Promise.all([
    paymentsSince(ctx, found),
    invoiceOf(ctx, targetOf(found)),
  ])
  const paid = listed
    .filter(({ status }) => status === 'succeeded')
    .reduce((sum, { amountMinor }) => sum + amountMinor, 0)
  let due = Math.max(0, found.amountMinor - paid)
  if (invoice) {
    due = invoice.status === 'open' ? Math.min(due, invoice.dueMinor) : 0
  }
  const partial = found.partial ?? null
  const next = due > 0 ? nextAmount(partial, { due, paid }) : 0
  return { due, invoice, listed, next, paid, partial }
}

const stateOf = (
  now: Date,
  found: Session,
  { due, listed, paid }: Awaited<ReturnType<typeof situationOf>>,
): SessionView['state'] => {
  if (due === 0) {
    return 'paid'
  }
  // Un paiement en vérification ne disparaît pas sous les yeux du payeur.
  if (listed.some(({ status }) => status === 'processing')) {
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
  const { due, invoice, next, paid, partial } = situation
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
              amountMinor: partial?.mode === 'free' ? due : next,
              currency: found.currency,
            }),
          ),
        ]
      : [],
    paidMinor: paid,
    partial,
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
  const { due, next, partial } = situation
  if (!acceptsAmount(partial, amountMinor, { due, next })) {
    throw refusal('AMOUNT_REFUSED', `${amountMinor}: expected ${next}, at most ${due}`)
  }
  return await ctx.use(startAttempt)({
    ...chosen,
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
      : (await shownPayments(ctx, await paymentsSince(ctx, found))).some(
          ({ receipt }) => receipt?.settlementId === id,
        )
  if (!owned) {
    throw refusal('DOCUMENT_NOT_IN_SESSION', `${type}/${id}`)
  }
  return { id, type }
}
