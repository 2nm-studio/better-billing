// Les adresses du serveur : les vôtres sous /app, celles de Billing sous /api/billing.
import { BillingError } from '@2nm-studio/better-billing'
import { answer } from '../admin/demo.js'
import { subscriptionActions, subscriptionState } from './abonnements.js'
import { directoryActions, directoryState } from './annuaire.js'
import { billing } from './billing.js'
import { commitmentActions, commitmentState } from './engagements.js'
import { eventActions, eventState, journal, receiveHook } from './evenements.js'
import { actions, paymentLink, state } from './factures.js'
import { messageActions, messageState } from './messages.js'
import { erase } from './store.js'

/** La composition, telle que le panneau de gauche la montre. */
const composition = () => {
  const { contracts, events, listeners, operations, plugins, tables } = billing.$registry
  return {
    contracts: [...contracts],
    events: [...events],
    listeners,
    operations: [...operations],
    plugins,
    tables: [...tables.keys()],
  }
}

const PAY = /^\/payer\/(?<invoiceId>[^/]+)$/u
const ACTION = /^\/app\/do\/(?<name>[a-zA-Z]+)$/u

const act = async (name: string, request: Request): Promise<Response> => {
  const action = {
    ...actions,
    ...directoryActions,
    ...eventActions,
    ...messageActions,
    ...subscriptionActions,
    ...commitmentActions,
  }[name]
  if (!action) {
    return new Response(null, { status: 404 })
  }
  try {
    return Response.json(await action(await request.json()))
  } catch (error) {
    if (!(error instanceof BillingError)) {
      throw error
    }
    return Response.json({ code: error.code, message: error.message }, { status: 400 })
  }
}

/** Les écrans qui lisent l'état d'un client. */
const CUSTOMER_STATES = new Map<string, (customer: string) => Promise<unknown>>([
  ['/app/commitment', commitmentState],
  ['/app/subscription', subscriptionState],
])

export const serve = async (request: Request): Promise<Response> => {
  const url = new URL(request.url)
  const origin = request.headers.get('origin')
  if (origin !== null && origin !== url.origin) {
    return new Response(null, { status: 403 })
  }
  const invoiceId = PAY.exec(url.pathname)?.groups?.invoiceId
  if (invoiceId) {
    const { url: page } = await paymentLink(decodeURIComponent(invoiceId))
    return Response.redirect(page ?? url.origin, 302)
  }
  if (url.pathname === '/app/state') {
    return Response.json(state())
  }
  const stateOf = CUSTOMER_STATES.get(url.pathname)
  if (stateOf) {
    return Response.json(await stateOf(url.searchParams.get('customer') ?? ''))
  }
  if (url.pathname === '/app/directory') {
    return Response.json(directoryState())
  }
  if (url.pathname === '/app/message') {
    return Response.json(await messageState(url.searchParams.get('key') ?? ''))
  }
  if (url.pathname === '/app/hooks' && request.method === 'POST') {
    return await receiveHook(request)
  }
  if (url.pathname === '/app/events') {
    return Response.json(await eventState())
  }
  if (url.pathname === '/app/journal') {
    return Response.json(await journal())
  }
  // L'adresse de base du portail, telle que Billing l'a montée.
  if (url.pathname === '/app/portal') {
    return Response.json({ url: billing.$registry.prefixes.admin?.[0] })
  }
  if (url.pathname === '/app/composition') {
    return Response.json(composition())
  }
  if (url.pathname === '/app/reset' && request.method === 'POST') {
    await erase()
    // Le serveur doit ensuite recharger l'application : Billing retient des lignes déjà posées.
    return Response.json({ reload: true })
  }
  const name = ACTION.exec(url.pathname)?.groups?.name
  if (name && request.method === 'POST') {
    return await act(name, request)
  }
  return await answer(request)
}
