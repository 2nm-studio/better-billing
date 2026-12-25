/**
 * Porter la facture et le reçu à leur destinataire. Sans adresse, rien ne part.
 *
 * L'envoi part d'un écouteur qui n'écrit rien : la transaction d'un écouteur
 * consomme son événement, et un envoi raté après elle ne serait pas retenté.
 * Avec un PDF, c'est donc `DocumentProduced` qui le déclenche.
 */

import type { Context } from '../../../core/index.js'
import type { getProfile } from '../../directory/contract/index.js'
import { sendNotification } from '../../notifications/contract/index.js'
import type { DocumentKind } from '../contract/documents.js'
import { invoiceIssuedMessage, receiptIssuedMessage } from '../contract/messages.js'
import { settlementsTable } from '../contract/tables.js'
import { drawerOf } from './documents/settings.js'
import type { InvoicingOptions } from './settings.js'
import { lookupOf } from './settings.js'
import { load } from './store.js'
import { getDocument } from './use-cases/document.js'
import { viewOf } from './view.js'

type Sending = Context<never, typeof getProfile | typeof sendNotification>

const emailOf = (details: Readonly<Record<string, unknown>> | null | undefined) => {
  const email = details?.email
  return typeof email === 'string' && email ? email : undefined
}

/** Un PDF est-il produit pour ce genre de document ? */
export const produces = (options: InvoicingOptions, type: DocumentKind): boolean =>
  Boolean(options.storage && drawerOf(options, type))

/** La pièce jointe, quand un document a été produit et gardé. */
const attached = async (
  options: InvoicingOptions,
  ctx: Sending,
  type: DocumentKind,
  id: string,
) => {
  if (!produces(options, type)) {
    return {}
  }
  const file = await getDocument(options, ctx, { id, type })
  if (file.status !== 'ready') {
    return {}
  }
  const { base64, contentType, fileName } = file
  return { attachments: [{ content: base64, contentType, name: fileName }] }
}

export const deliverInvoice = async (
  options: InvoicingOptions,
  ctx: Sending,
  invoiceId: string,
): Promise<void> => {
  const send = ctx.use(sendNotification)
  if (!(options.delivery && send)) {
    return
  }
  // Relue à chaque essai : annulée ou payée entre-temps, elle ne part plus.
  const invoice = viewOf(await load(ctx.db, invoiceId))
  const to = emailOf(invoice.recipient.details)
  const { currency, dueMinor, dueOn, number, status } = invoice
  if (!(to && number && status === 'open')) {
    return
  }
  const message = options.delivery.messages?.invoiceIssued ?? invoiceIssuedMessage
  const replyTo = emailOf(invoice.issuer.details)
  await send({
    ...message.compose({ currency, dueMinor, dueOn, number }),
    ...(await attached(options, ctx, 'invoice', invoiceId)),
    ...(replyTo && { replyTo }),
    // Une clé par document : un nouvel exemplaire du PDF ne renvoie rien.
    key: `invoicing.invoice-issued:${invoiceId}`,
    to,
  })
}

export const deliverReceipt = async (
  options: InvoicingOptions,
  ctx: Sending,
  settlementId: string,
): Promise<void> => {
  const send = ctx.use(sendNotification)
  if (!(options.delivery && send)) {
    return
  }
  const receipt = await ctx.db.find(settlementsTable, { id: settlementId })
  if (!receipt?.number) {
    return
  }
  const to = emailOf(await lookupOf(ctx)(receipt.recipient))
  if (!to) {
    return
  }
  const { amountMinor, currency, number } = receipt
  const message = options.delivery.messages?.receiptIssued ?? receiptIssuedMessage
  await send({
    ...message.compose({ amountMinor, currency, number }),
    ...(await attached(options, ctx, 'receipt', settlementId)),
    key: `invoicing.receipt-issued:${settlementId}`,
    to,
  })
}
