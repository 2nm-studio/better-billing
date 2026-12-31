// Paiements vérifiés à la main, webhooks envoyés, tâches planifiées : côté serveur.
import { advance } from '../admin/clock.js'
import { billing } from './billing.js'
import type { Done, Input } from './factures.js'
import { readJson, writeJson } from './store.js'

/** L'adresse de « votre comptabilité » : ici, une route de cette même application. */
const RECEIVER = 'http://127.0.0.1:6050/app/hooks'
const PAYMENT = 'billing.payment.succeeded'

export interface Hook {
  readonly at: string
  readonly body: string
  readonly headers: readonly string[]
}

const attemptOf = async (invoiceId: string) => {
  const [payment] = await billing.payments.list({ target: { id: invoiceId, type: 'invoice' } })
  const whole = payment ? await billing.payments.get({ paymentId: payment.id }) : null
  return whole?.attempts.at(-1)?.id ?? ''
}

const relay = async () => {
  await billing.$processEvents()
  await billing.$runTask('webhooks.retry')
}

const destination = async () => {
  const rows = await billing.webhooks.listDestinations({})
  return rows.find(({ url }) => url === RECEIVER)
}

export const eventActions: Record<string, (input: Input) => Promise<Done>> = {
  declare: async ({ invoiceId = '' }) => {
    const invoice = await billing.invoicing.get({ invoiceId })
    await billing.payments.manual.declare({
      amountMinor: invoice?.dueMinor ?? 0,
      currency: invoice?.currency ?? 'XAF',
      payer: { id: 'p-43', type: 'patient' },
      reference: `VIR-${crypto.randomUUID().slice(0, 8)}`,
      target: { id: invoiceId, type: 'invoice' },
    })
    return { message: 'Virement annoncé : il attend votre vérification.' }
  },
  payNow: async () => {
    const invoice = await billing.invoicing.issue({
      idempotencyKey: crypto.randomUUID(),
      lines: [{ description: 'Consultation', quantity: 1, unitAmountMinor: 15_000 }],
      recipient: { ref: { id: 'p-44', type: 'patient' } },
    })
    const { attemptId } = await billing.payments.manual.declare({
      amountMinor: invoice.dueMinor,
      currency: invoice.currency,
      payer: { id: 'p-44', type: 'patient' },
      reference: `VIR-${crypto.randomUUID().slice(0, 8)}`,
      target: { id: invoice.invoiceId, type: 'invoice' },
    })
    await billing.payments.manual.confirm({ attemptId })
    await relay()
    return { message: `${invoice.number} payée : l’événement ${PAYMENT} est parti.` }
  },
  receiver: ({ mode = 'up' }) => {
    writeJson('receiver.json', mode)
    return Promise.resolve({
      message: mode === 'down' ? 'Votre comptabilité répond 500.' : 'Votre comptabilité répond.',
    })
  },
  reject: async ({ invoiceId = '' }) => {
    await billing.payments.manual.reject({
      attemptId: await attemptOf(invoiceId),
      note: 'Virement introuvable sur le relevé',
    })
    return { message: 'Rejeté : la facture reste due.' }
  },
  retry: async () => {
    // Le délai entre deux essais grandit : on le laisse passer.
    advance(1)
    await relay()
    return { message: 'Un jour plus tard : les envois en échec sont repartis.' }
  },
  runTask: async ({ key = '' }) => {
    await billing.$processEvents()
    await billing.$runTask(key)
    return { message: `${key} exécutée.` }
  },
  watch: async () => {
    if (!(await destination())) {
      await billing.webhooks.createDestination({ events: [PAYMENT], url: RECEIVER })
    }
    return { message: 'Destination enregistrée.' }
  },
}

/** La route de « votre comptabilité » : elle note ce qu'elle reçoit. */
export const receiveHook = async (request: Request): Promise<Response> => {
  if (readJson<'down' | 'up'>('receiver.json', 'up') === 'down') {
    return new Response(null, { status: 500 })
  }
  const hook: Hook = {
    at: new Date().toISOString(),
    body: await request.text(),
    headers: [...request.headers.keys()].filter((name) => name.startsWith('x-billing')),
  }
  writeJson('hooks.json', [hook, ...readJson<Hook[]>('hooks.json', [])].slice(0, 5))
  return new Response(null, { status: 204 })
}

export const eventState = async () => {
  const known = await destination()
  return {
    dispatches: known
      ? await billing.webhooks.listDispatches({ destinationId: known.id, limit: 5 })
      : [],
    hooks: readJson<Hook[]>('hooks.json', []),
    tasks: billing.$tasks.map(({ cron, name }) => ({ cron, name })),
    watching: Boolean(known),
  }
}

export const journal = async () => await billing.auditor.list({ limit: 30 })
