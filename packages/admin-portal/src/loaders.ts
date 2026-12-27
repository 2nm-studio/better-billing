/** Ce que chaque écran lit, sur le serveur, au nom de la personne connectée. */
import type { ServedBilling } from '@2nm-studio/better-billing/core'
import { z } from 'zod'
import type {
  CustomerRowData,
  InvoiceRowData,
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
  customers: 'directory.search',
  invoices: 'invoicing.list',
  payments: 'payments.list',
}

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
  return (['overview', 'invoices', 'payments', 'customers'] as const).filter(
    (id) => id === 'overview' || kept.has(id),
  )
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
  const rows = found.map(
    ({ invoiceId, recipient, ...invoice }): InvoiceRowData => ({
      ...invoice,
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

export const overview = async (portal: Portal): Promise<OverviewData> => {
  const sections = await sectionsOf(portal)
  if (!sections.includes('payments')) {
    return { counts: [] }
  }
  const waiting = z
    .array(paymentOf)
    .parse(await portal.billing.call('payments.list', { limit: PAGE, status: 'processing' })).length
  return { counts: waiting > 0 ? [{ section: 'payments', waiting }] : [] }
}

const decision = z.object({
  attemptId: z.string().min(1),
  decision: z.enum(['confirm', 'reject']),
  provider: z.string().regex(/^[a-z][a-z0-9]*$/iu),
})

/** `authorize` tranche de nouveau : le formulaire ne donne aucun droit. */
export const decide = async (portal: Portal, form: FormData) => {
  const asked = decision.parse(Object.fromEntries(form))
  await portal.billing.call(`payments.${asked.provider}.${asked.decision}`, {
    attemptId: asked.attemptId,
  })
  return { done: asked.decision }
}
