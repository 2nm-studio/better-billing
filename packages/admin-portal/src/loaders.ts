/** Ce que chaque écran lit, sur le serveur, au nom de la personne connectée. */
import type { ServedBilling } from '@2nm-studio/better-billing/core'
import { z } from 'zod'
import { day, money, statusLabel } from './app/format.js'
import type {
  ChartData,
  ChartId,
  CustomerRowData,
  InvoiceRowData,
  ListData,
  ListId,
  OverviewData,
  PaymentRowData,
  SectionId,
  ShellData,
} from './data.js'

const PAGE = 50
const ref = z.object({ id: z.string(), type: z.string() })

const brandOf = z.object({
  logo: z.string().optional(),
  name: z.string(),
  primary: z.string().optional(),
})
const paymentOf = z.object({
  amountMinor: z.number(),
  createdAt: z.string(),
  currency: z.string(),
  id: z.string(),
  payer: ref,
  status: z.string(),
})
const attemptsOf = z.object({
  attempts: z.array(z.object({ id: z.string(), provider: z.string(), status: z.string() })),
})
const invoiceOf = z.object({
  currency: z.string(),
  dueMinor: z.number(),
  invoiceId: z.string(),
  number: z.string().nullable(),
  recipient: z.object({ ref }),
  status: z.string(),
  totalMinor: z.number(),
})
const entryOf = z.object({
  emails: z.array(z.object({ address: z.string() })).optional(),
  firstName: z.string().optional(),
  id: z.string(),
  lastName: z.string().optional(),
  name: z.string().optional(),
  type: z.string(),
})

/** La fonction qui ouvre chaque section : sans elle, ou sans le droit, la section disparaît. */
const OPENS: Readonly<Record<Exclude<SectionId, 'overview'>, string>> = {
  audit: 'auditor.list',
  calls: 'webhooks.listCalls',
  dispatches: 'webhooks.listDispatches',
  runs: 'workflows.listRuns',
  customers: 'directory.search',
  invoices: 'invoicing.list',
  payments: 'payments.list',
  products: 'catalog.listProducts',
  quotes: 'invoicing.listQuotes',
  subscriptions: 'subscriptions.list',
}

/** L'ordre du menu. */
const MENU: readonly SectionId[] = [
  'overview',
  'invoices',
  'quotes',
  'payments',
  'subscriptions',
  'products',
  'customers',
  'calls',
  'dispatches',
  'runs',
  'audit',
]

export interface Portal {
  /** `operation → action`, tel que le registre le publie. */
  readonly actions: ReadonlyMap<string, string>
  readonly billing: ServedBilling
  readonly hidden: ReadonlySet<string>
  readonly subtitle: false | string
  readonly title: false | string | undefined
}

/** `no` seulement : `depends` se tranche au moment de l'appel. */
const allowed = async ({ actions, billing }: Portal, operation: string): Promise<boolean> => {
  const action = actions.get(operation)
  if (action === undefined) {
    return false
  }
  const [answer] = await billing.can([{ action }])
  return answer !== 'no'
}

const nameOf = ({ firstName, id, lastName, name }: z.infer<typeof entryOf>): string =>
  name ?? ([firstName, lastName].filter(Boolean).join(' ') || id)

/** Les noms derrière les références ; la référence reste quand l'annuaire se tait. */
const namesOf = async ({ billing }: Portal, refs: readonly z.infer<typeof ref>[]) => {
  const names = new Map<string, string>()
  const types = [...new Set(refs.map(({ type }) => type))]
  await Promise.all(
    types.map(async (type) => {
      const ids = [...new Set(refs.filter((one) => one.type === type).map(({ id }) => id))]
      try {
        const found = await billing.call('directory.getMany', { ids: ids.slice(0, PAGE), type })
        for (const entry of z.array(entryOf).parse(found)) {
          names.set(`${type}/${entry.id}`, nameOf(entry))
        }
      } catch {
        // Type sans source, ou lecture refusée : la référence suffit.
      }
    }),
  )
  return ({ id, type }: z.infer<typeof ref>) => names.get(`${type}/${id}`) ?? id
}

export const sectionsOf = async (portal: Portal): Promise<readonly SectionId[]> => {
  const open = await Promise.all(
    Object.entries(OPENS).map(async ([id, operation]) =>
      !portal.hidden.has(id) && (await allowed(portal, operation)) ? [id] : [],
    ),
  )
  const kept = new Set<string>(open.flat())
  return MENU.filter((id) => id === 'overview' || kept.has(id))
}

const brandFor = async ({ billing }: Portal) => {
  try {
    return brandOf.parse(await billing.call('admin.brand', {}))
  } catch {
    return { logo: undefined, name: 'Admin', primary: undefined }
  }
}

export const shell = async (portal: Portal): Promise<ShellData> => {
  const [brand, sections] = await Promise.all([brandFor(portal), sectionsOf(portal)])
  return {
    brand: { logo: brand.logo ?? null, name: brand.name, primary: brand.primary ?? null },
    sections,
    subtitle: portal.subtitle || null,
    title: portal.title === false ? null : (portal.title ?? brand.name),
  }
}

const decidable = async (
  portal: Portal,
  paymentId: string,
): Promise<PaymentRowData['checking']> => {
  const found = attemptsOf.parse(await portal.billing.call('payments.get', { paymentId }))
  const attempt = found.attempts.find(({ status }) => status === 'processing')
  if (!(attempt && (await allowed(portal, `payments.${attempt.provider}.confirm`)))) {
    return null
  }
  return { attemptId: attempt.id, provider: attempt.provider }
}

export const payments = async (portal: Portal) => {
  const found = z
    .array(paymentOf)
    .parse(await portal.billing.call('payments.list', { limit: PAGE }))
  const nameFor = await namesOf(
    portal,
    found.map(({ payer }) => payer),
  )
  const rows = await Promise.all(
    found.map(
      async ({ payer, status, ...payment }): Promise<PaymentRowData> => ({
        ...payment,
        checking: status === 'processing' ? await decidable(portal, payment.id) : null,
        payer: nameFor(payer),
        status,
      }),
    ),
  )
  return { rows }
}

export const invoices = async (portal: Portal) => {
  const found = z
    .array(invoiceOf)
    .parse(await portal.billing.call('invoicing.list', { limit: PAGE }))
  const nameFor = await namesOf(
    portal,
    found.map(({ recipient }) => recipient.ref),
  )
  const mayCancel = await allowed(portal, 'invoicing.void')
  const rows = found.map(
    ({ invoiceId, recipient, ...invoice }): InvoiceRowData => ({
      ...invoice,
      cancellable: mayCancel && invoice.status === 'open',
      id: invoiceId,
      recipient: nameFor(recipient.ref),
    }),
  )
  return { rows }
}

export const customers = async (portal: Portal) => {
  const types = z
    .array(z.object({ type: z.string() }))
    .parse(await portal.billing.call('directory.types', {}))
  const found = await Promise.all(
    types.map(async ({ type }) =>
      z
        .object({ items: z.array(entryOf) })
        .parse(await portal.billing.call('directory.search', { limit: PAGE, type })),
    ),
  )
  const rows = found
    .flatMap(({ items }) => items)
    .map(
      (entry): CustomerRowData => ({
        email: entry.emails?.[0]?.address ?? null,
        id: entry.id,
        name: nameOf(entry),
        type: entry.type,
      }),
    )
  return { rows }
}

const countsOf = z.array(z.object({ count: z.number(), status: z.string() }))

const byStatus =
  (operation: string) =>
  async (portal: Portal): Promise<ChartData> => {
    const rows = countsOf
      .parse(await portal.billing.call(operation, {}))
      .map(({ count, status }) => ({ label: statusLabel(status), value: count }))
    return { groups: rows.length > 0 ? [{ rows, unit: null }] : [] }
  }

const BIGGEST = 8

/** Le reste dû par client, les plus gros d'abord, une série par devise. */
const receivables = async (portal: Portal): Promise<ChartData> => {
  const found = z
    .array(z.object({ currency: z.string(), dueMinor: z.number(), recipient: ref }))
    .parse(await portal.billing.call('invoicing.receivables', { limit: 100 }))
  const nameFor = await namesOf(
    portal,
    found.map(({ recipient }) => recipient),
  )
  const currencies = [...new Set(found.map(({ currency }) => currency))]
  return {
    groups: currencies.map((unit) => ({
      rows: found
        .filter(({ currency }) => currency === unit)
        .sort((a, b) => b.dueMinor - a.dueMinor)
        .slice(0, BIGGEST)
        .map(({ dueMinor, recipient }) => ({ label: nameFor(recipient), value: dueMinor })),
      unit,
    })),
  }
}

/** Chaque graphique est autonome : masqué, le navigateur ne le demande pas. */
export const CHARTS: Readonly<
  Record<
    ChartId,
    { readonly load: (portal: Portal) => Promise<ChartData>; readonly operation: string }
  >
> = {
  invoices: { load: byStatus('invoicing.statusCounts'), operation: 'invoicing.statusCounts' },
  payments: { load: byStatus('payments.statusCounts'), operation: 'payments.statusCounts' },
  receivables: { load: receivables, operation: 'invoicing.receivables' },
}

const chartsOf = async (portal: Portal, sections: readonly SectionId[]) => {
  const open = await Promise.all(
    (['receivables', 'payments', 'invoices'] as const).map(async (id) =>
      sections.includes(id === 'payments' ? 'payments' : 'invoices') &&
      (await allowed(portal, CHARTS[id].operation))
        ? [id]
        : [],
    ),
  )
  return open.flat()
}

const quoteOf = z.object({
  currency: z.string(),
  grossMinor: z.number(),
  discountMinor: z.number(),
  number: z.string().nullable(),
  quoteId: z.string(),
  recipient: z.object({ ref }),
  status: z.string(),
  taxMinor: z.number(),
  netMinor: z.number(),
})

const quotes = async (portal: Portal): Promise<ListData> => {
  const found = z
    .array(quoteOf)
    .parse(await portal.billing.call('invoicing.listQuotes', { limit: PAGE }))
  const nameFor = await namesOf(
    portal,
    found.map(({ recipient }) => recipient.ref),
  )
  return {
    rows: found.map(({ currency, netMinor, number, quoteId, recipient, status, taxMinor }) => ({
      cells: [
        number ?? 'Brouillon',
        nameFor(recipient.ref),
        money(netMinor + taxMinor, currency),
        statusLabel(status),
      ],
      id: quoteId,
    })),
  }
}

const productsOf = z.object({
  rows: z.array(
    z.object({ key: z.string(), kind: z.string(), name: z.string(), status: z.string() }),
  ),
})

const products = async (portal: Portal): Promise<ListData> => {
  const { rows } = productsOf.parse(
    await portal.billing.call('catalog.listProducts', { limit: PAGE }),
  )
  return {
    rows: rows.map(({ key, kind, name, status }) => ({
      cells: [name, key, kind, statusLabel(status)],
      id: key,
    })),
  }
}

const subscriptionsOf = z.object({
  rows: z.array(
    z.object({
      id: z.string(),
      paidUntil: z.string().nullable(),
      quantity: z.number(),
      status: z.string(),
      subscriber: ref,
    }),
  ),
})

const subscriptions = async (portal: Portal): Promise<ListData> => {
  const { rows } = subscriptionsOf.parse(
    await portal.billing.call('subscriptions.list', { limit: PAGE }),
  )
  const nameFor = await namesOf(
    portal,
    rows.map(({ subscriber }) => subscriber),
  )
  return {
    rows: rows.map(({ id, paidUntil, quantity, status, subscriber }) => ({
      cells: [
        nameFor(subscriber),
        String(quantity),
        paidUntil ? day(paidUntil) : '—',
        statusLabel(status),
      ],
      id,
    })),
  }
}

const calls = async (portal: Portal): Promise<ListData> => {
  const found = z
    .array(
      z.object({
        id: z.string(),
        path: z.string(),
        receivedAt: z.string(),
        status: z.string(),
        tries: z.number(),
      }),
    )
    .parse(await portal.billing.call('webhooks.listCalls', { limit: PAGE }))
  return {
    rows: found.map(({ id, path, receivedAt, status, tries }) => ({
      cells: [path, day(receivedAt), String(tries), statusLabel(status)],
      id,
    })),
  }
}

const dispatches = async (portal: Portal): Promise<ListData> => {
  const found = z
    .array(
      z.object({ eventType: z.string(), id: z.string(), status: z.string(), tries: z.number() }),
    )
    .parse(await portal.billing.call('webhooks.listDispatches', { limit: PAGE }))
  return {
    rows: found.map(({ eventType, id, status, tries }) => ({
      cells: [eventType, String(tries), statusLabel(status)],
      id,
    })),
  }
}

const runs = async (portal: Portal): Promise<ListData> => {
  const found = z
    .array(
      z.object({
        createdAt: z.string(),
        id: z.string(),
        key: z.string(),
        status: z.string(),
        workflow: z.string(),
      }),
    )
    .parse(await portal.billing.call('workflows.listRuns', { limit: PAGE }))
  return {
    rows: found.map(({ createdAt, id, key, status, workflow }) => ({
      cells: [workflow, key, day(createdAt), statusLabel(status)],
      id,
    })),
  }
}

const audit = async (portal: Portal): Promise<ListData> => {
  const found = z
    .array(
      z.object({
        actorId: z.string().nullable(),
        id: z.string(),
        operation: z.string(),
        outcome: z.string(),
        time: z.string(),
      }),
    )
    .parse(await portal.billing.call('auditor.list', { limit: PAGE }))
  return {
    rows: found.map(({ actorId, id, operation, outcome, time }) => ({
      cells: [day(time), actorId ?? 'Système', operation, statusLabel(outcome)],
      id,
    })),
  }
}

export const LISTS: Readonly<Record<ListId, (portal: Portal) => Promise<ListData>>> = {
  audit,
  calls,
  dispatches,
  products,
  quotes,
  runs,
  subscriptions,
}

export const overview = async (portal: Portal): Promise<OverviewData> => {
  const sections = await sectionsOf(portal)
  const charts = await chartsOf(portal, sections)
  if (!sections.includes('payments')) {
    return { charts, counts: [] }
  }
  const waiting = z
    .array(paymentOf)
    .parse(await portal.billing.call('payments.list', { limit: PAGE, status: 'processing' })).length
  return { charts, counts: waiting > 0 ? [{ section: 'payments', waiting }] : [] }
}

const decision = z.object({
  attemptId: z.string().min(1),
  decision: z.enum(['confirm', 'reject']),
  provider: z.string().regex(/^[a-z][a-z0-9]*$/iu),
})

/** `authorize` tranche de nouveau : le formulaire ne donne aucun droit. */
const cancellation = z.object({ invoiceId: z.string().min(1) })

export const decide = async (portal: Portal, form: FormData) => {
  if (form.has('invoiceId')) {
    await portal.billing.call('invoicing.void', cancellation.parse(Object.fromEntries(form)))
    return { done: 'void' }
  }
  const asked = decision.parse(Object.fromEntries(form))
  await portal.billing.call(`payments.${asked.provider}.${asked.decision}`, {
    attemptId: asked.attemptId,
  })
  return { done: asked.decision }
}
