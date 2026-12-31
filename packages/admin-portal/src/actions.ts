/** Un bouton d'un écran devient une fonction de Billing, au nom de la personne. */
import { AccessError, BillingError, ValidationError } from '@2nm-studio/better-billing/core'
import { z } from 'zod'
import { COMMERCE } from './commerce.js'
import type { Ref } from './context.js'
import { minor } from './context.js'
import { need, numberOf, rowId, text } from './values.js'

export const asked = z.object({
  action: z.string(),
  /** Une clé par envoi : le même clic rejoué n'écrit pas deux fois. */
  key: z.uuid(),
  lines: z.array(z.record(z.string(), z.unknown())).default([]),
  products: z.array(z.record(z.string(), z.unknown())).default([]),
  /** Les identifiants de la fiche ouverte. */
  row: z
    .object({
      attemptId: z.string().optional(),
      id: z.string().optional(),
      key: z.string().optional(),
      periodId: z.string().optional(),
      stepId: z.string().optional(),
      workflow: z.string().optional(),
    })
    .prefault({}),
  values: z.record(z.string(), z.unknown()).default({}),
})
export type Asked = z.output<typeof asked>

export interface Acting {
  readonly call: (operation: string, input: unknown) => Promise<unknown>
  /** L'identifiant derrière un numéro de facture. */
  readonly invoiceOf: (number: string) => string
  /** L'identifiant derrière `PAY-…` et derrière un numéro de reçu. */
  readonly paymentOf: (label: string) => string
  /** Le plan derrière `Nom · 2`. */
  readonly planIdOf: (label: string) => string
  /** La version derrière `Nom · 2`. */
  readonly planOf: (label: string) => string
  readonly receiptOf: (label: string) => string
  /** La référence derrière un nom affiché. */
  readonly refOf: (name: string) => Ref
}

/** Ce que l'écran ouvre ensuite : la fiche touchée, ou une adresse à copier. */
export interface Done {
  readonly id?: string | undefined
  readonly screen?: string | undefined
  readonly url?: string | undefined
}

const documentKind = z.enum(['credit-note', 'debit-note', 'invoice', 'quote', 'receipt', 'refund'])

const METHODS: Readonly<Record<string, string>> = {
  Autre: 'other',
  Espèces: 'cash',
  'Mobile Money': 'mobile_money',
  Virement: 'bank',
}
const FEATURE: Readonly<Record<string, string>> = {
  'Oui ou non': 'boolean',
  'Maximum en même temps': 'capacity',
  'Quota qui se dépense': 'consumable',
  Réglage: 'value',
}

const discountOf = (from: Readonly<Record<string, unknown>>, currency: string) => {
  const amount = numberOf(from.Remise)
  const rate = numberOf(from.Taux)
  const label = text(from.Libellé)
  if (amount !== undefined) {
    return { amountMinor: minor(amount, currency), ...(label && { label }) }
  }
  return rate === undefined
    ? undefined
    : { rateBp: Math.round(rate * 100), ...(label && { label }) }
}

const codes = (value: unknown): readonly string[] | undefined => {
  const given = text(value)
  return given === undefined ? undefined : given.split(',').map((code) => code.trim())
}

const linesOf = ({ lines }: Asked, currency: string) =>
  lines.map((line) => {
    const discount = discountOf(line, currency)
    const taxes = codes(line.Taxes)
    return {
      description: need(line.Description, 'Description'),
      quantity: numberOf(line.Quantité) ?? 1,
      unitAmountMinor: minor(numberOf(line['Prix unitaire']) ?? 0, currency),
      ...(discount && { discount }),
      ...(taxes && { taxes }),
    }
  })

const currencyOf = ({ values }: Asked): string => text(values.Devise) ?? 'XAF'

/** Le corps d'une facture ou d'un devis. */
const documentOf = (acting: Acting, request: Asked) => {
  const { values } = request
  const currency = currencyOf(request)
  const discount = discountOf(values, currency)
  const taxes = codes(values.Taxes)
  return {
    currency,
    lines: linesOf(request, currency),
    recipient: { ref: acting.refOf(need(values.Client, 'Client')) },
    ...(discount && { discount }),
    ...(taxes && { taxes }),
  }
}

const invoiceBody = (acting: Acting, request: Asked) => {
  const dueOn = text(request.values.Échéance)
  return { ...documentOf(acting, request), ...(dueOn && { dueOn }) }
}

const quoteBody = (acting: Acting, request: Asked) => {
  const validUntil = text(request.values.Validité)
  return { ...documentOf(acting, request), ...(validUntil && { validUntil }) }
}

const money = (request: Asked, value: unknown = request.values.Montant) => {
  const currency = currencyOf(request)
  return { amountMinor: minor(numberOf(value) ?? 0, currency), currency }
}

/** Un montant laissé vide : la bibliothèque le lit sur le paiement. */
const typedMoney = (request: Asked) =>
  numberOf(request.values.Montant) === undefined ? {} : money(request)

const idOf = (name: string) => z.object({ [name]: z.string() })

export type Gesture = (acting: Acting, request: Asked) => Promise<Done>

const issuing =
  (operation: string, idName: 'invoiceId' | 'quoteId', screen: string): Gesture =>
  async (acting, request) => {
    await acting.call(operation, { idempotencyKey: request.key, [idName]: rowId(request) })
    return { id: rowId(request), screen }
  }

const onQuote =
  (operation: string): Gesture =>
  async (acting, request) => {
    await acting.call(operation, { quoteId: rowId(request) })
    return { id: rowId(request), screen: 'devis' }
  }

const adjust =
  (operation: string): Gesture =>
  async (acting, request) => {
    const invoiceId = request.row.id ?? acting.invoiceOf(need(request.values.Facture, 'Facture'))
    const currency = currencyOf(request)
    await acting.call(operation, {
      idempotencyKey: request.key,
      invoiceId,
      lines: linesOf(request, currency),
      reason: need(request.values.Motif, 'Motif'),
    })
    return { id: invoiceId, screen: 'factures' }
  }

const startPayment =
  (operation: string): Gesture =>
  async (acting, request) => {
    const { values } = request
    const reference = text(values.Référence)
    const note = text(values.Note)
    const made = idOf('paymentId').parse(
      await acting.call(operation, {
        ...money(request),
        payer: acting.refOf(need(values.Client, 'Client')),
        target: {
          id: acting.invoiceOf(need(values.Objet, 'Objet')),
          type: 'invoice',
        },
        ...(reference && { reference }),
        ...(note && { note }),
      }),
    )
    return { id: made.paymentId, screen: 'paiements' }
  }

const decide =
  (operation: string): Gesture =>
  async (acting, request) => {
    const note = text(request.values.Note) ?? text(request.values.Motif)
    await acting.call(operation, {
      attemptId: need(request.row.attemptId, 'attemptId'),
      ...(note && { note }),
    })
    return { id: rowId(request), screen: 'paiements' }
  }

const onProduct =
  (operation: string): Gesture =>
  async (acting, request) => {
    await acting.call(operation, { key: need(request.row.key, 'key') })
    return { id: rowId(request), screen: 'catalogue' }
  }

const onRun =
  (operation: string): Gesture =>
  async (acting, { row }) => {
    await acting.call(operation, { key: need(row.key, 'key'), workflow: row.workflow })
    return { screen: 'parcours' }
  }

/** La bibliothèque demande un nom anglais : sans lui, le français en tient lieu. */
const namesOf = (values: Readonly<Record<string, unknown>>) => {
  const fr = text(values.Nom)
  const en = text(values['Nom anglais']) ?? fr
  return en ? { en, ...(fr && { fr }) } : undefined
}

const destination = (values: Asked['values']) => ({
  events: values.Événements,
  url: need(values.Adresse, 'Adresse'),
})

const toggle =
  (active: boolean): Gesture =>
  async (acting, request) => {
    await acting.call('webhooks.updateDestination', { active, destinationId: rowId(request) })
    return { id: rowId(request), screen: 'destinations' }
  }

export const GESTURES: Readonly<Record<string, Gesture>> = {
  createDestination: async (acting, request) => {
    await acting.call('webhooks.createDestination', destination(request.values))
    return { screen: 'destinations' }
  },
  disableDestination: toggle(false),
  enableDestination: toggle(true),
  removeDestination: async (acting, request) => {
    await acting.call('webhooks.removeDestination', { destinationId: rowId(request) })
    return { screen: 'destinations' }
  },
  updateDestination: async (acting, request) => {
    await acting.call('webhooks.updateDestination', {
      ...destination(request.values),
      destinationId: rowId(request),
    })
    return { id: rowId(request), screen: 'destinations' }
  },
  ...COMMERCE,
  addFeature: async (acting, request) => {
    const { values } = request
    const unit = text(values.Unité)
    const name = namesOf(values)
    await acting.call('catalog.addFeature', {
      key: need(values.Clé, 'Clé'),
      productKey: need(request.row.key, 'key'),
      type: FEATURE[need(values.Type, 'Type')],
      ...(unit && { unit }),
      ...(name && { name }),
    })
    return { id: rowId(request), screen: 'catalogue' }
  },
  // La fiche envoie tout : un champ vidé retire le nom ou l'unité.
  updateFeature: async (acting, request) => {
    const { values } = request
    await acting.call('catalog.updateFeature', {
      key: need(values.Clé, 'Clé'),
      name: namesOf(values) ?? null,
      productKey: need(request.row.key, 'key'),
      unit: text(values.Unité) ?? null,
    })
    return { id: rowId(request), screen: 'catalogue' }
  },
  archiveProduct: onProduct('catalog.archiveProduct'),
  cancelQuote: onQuote('invoicing.cancelQuote'),
  confirm: decide('payments.manual.confirm'),
  convertQuote: async (acting, request) => {
    const dueOn = text(request.values.Échéance)
    const made = idOf('invoiceId').parse(
      await acting.call('invoicing.convertQuote', {
        idempotencyKey: request.key,
        quoteId: rowId(request),
        ...(dueOn && { dueOn }),
      }),
    )
    return { id: made.invoiceId, screen: 'factures' }
  },
  createDraft: async (acting, request) => {
    const made = idOf('invoiceId').parse(
      await acting.call('invoicing.createDraft', {
        ...invoiceBody(acting, request),
        idempotencyKey: request.key,
      }),
    )
    return { id: made.invoiceId, screen: 'factures' }
  },
  createProduct: async (acting, request) => {
    const { values } = request
    const made = idOf('id').parse(
      await acting.call('catalog.createProduct', {
        key: need(values.Clé, 'Clé'),
        kind: values.Genre === 'Bien' ? 'good' : 'service',
        name: need(values.Nom, 'Nom'),
      }),
    )
    return { id: made.id, screen: 'catalogue' }
  },
  createQuoteDraft: async (acting, request) => {
    const made = idOf('quoteId').parse(
      await acting.call('invoicing.createQuoteDraft', {
        ...quoteBody(acting, request),
        idempotencyKey: request.key,
      }),
    )
    return { id: made.quoteId, screen: 'devis' }
  },
  declare: startPayment('payments.manual.declare'),
  discardDraft: async (acting, request) => {
    await acting.call('invoicing.discardDraft', { invoiceId: rowId(request) })
    return { screen: 'factures' }
  },
  discardQuote: async (acting, request) => {
    await acting.call('invoicing.discardQuote', { quoteId: rowId(request) })
    return { screen: 'devis' }
  },
  issue: issuing('invoicing.issue', 'invoiceId', 'factures'),
  issueCreditNote: adjust('invoicing.issueCreditNote'),
  issueDebitNote: adjust('invoicing.issueDebitNote'),
  issueQuote: issuing('invoicing.issueQuote', 'quoteId', 'devis'),
  produceDocument: async (acting, request) => {
    const type = documentKind.parse(request.values.Document)
    const made = z
      .object({ base64: z.string().optional(), contentType: z.string().optional() })
      .parse(await acting.call('invoicing.produceDocument', { id: rowId(request), type }))
    return {
      id: rowId(request),
      ...(made.base64 && { url: `data:${made.contentType};base64,${made.base64}` }),
    }
  },
  publishProduct: onProduct('catalog.publishProduct'),
  record: startPayment('payments.manual.record'),
  recordAdvance: async (acting, request) => {
    await acting.call('invoicing.recordAdvance', {
      ...typedMoney(request),
      idempotencyKey: request.key,
      paymentId: acting.paymentOf(need(request.values.Paiement, 'Paiement')),
      recipient: acting.refOf(need(request.values.Client, 'Client')),
    })
    return { screen: 'encaissements' }
  },
  recordPayment: async (acting, request) => {
    await acting.call('invoicing.recordPayment', {
      ...typedMoney(request),
      idempotencyKey: request.key,
      invoiceId: rowId(request),
      paymentId: acting.paymentOf(need(request.values.Paiement, 'Paiement')),
    })
    return { id: rowId(request), screen: 'factures' }
  },
  recordRefund: async (acting, request) => {
    const { values } = request
    const source = need(values.Source, 'Source')
    const reference = text(values.Référence)
    await acting.call('invoicing.recordRefund', {
      ...money(request),
      idempotencyKey: request.key,
      method: METHODS[need(values['Moyen de remboursement'], 'Moyen de remboursement')],
      reason: need(values.Motif, 'Motif'),
      source:
        acting.invoiceOf(source) === source
          ? { settlementId: acting.receiptOf(source) }
          : { invoiceId: acting.invoiceOf(source) },
      ...(reference && { reference }),
    })
    return { screen: 'remboursements' }
  },
  reject: decide('payments.manual.reject'),
  replace: async (acting, request) => {
    const made = idOf('invoiceId').parse(
      await acting.call('invoicing.replace', {
        ...invoiceBody(acting, request),
        idempotencyKey: request.key,
        invoiceId: rowId(request),
      }),
    )
    return { id: made.invoiceId, screen: 'factures' }
  },
  createSession: async (acting, { values }) => {
    const currency = text(values.Devise) ?? 'XAF'
    const minimum = numberOf(values.Minimum)
    const tranches = Object.entries(values)
      .filter(([name]) => name.startsWith('Tranche '))
      .map(([, amount]) => minor(Number(amount), currency))
    const returnUrl = text(values['Adresse de retour'])
    const made = z.object({ url: z.string() }).parse(
      await acting.call('checkout.createHostedSession', {
        expiresInDays: numberOf(values.Jours) ?? 7,
        target: { id: acting.invoiceOf(need(values.Objet, 'Objet')), type: 'invoice' },
        ...(values.Partiel === 'Libre' && {
          partial: {
            mode: 'free',
            ...(minimum !== undefined && { minimumMinor: minor(minimum, currency) }),
          },
        }),
        ...(values.Partiel === 'Échéances' && {
          partial: { amountsMinor: tranches, mode: 'installments' },
        }),
        ...(returnUrl && { returnUrl }),
      }),
    )
    return { url: made.url }
  },
  runStep: async (acting, { row }) => {
    await acting.call('workflows.runStep', { stepId: need(row.stepId, 'stepId') })
    return { screen: 'parcours' }
  },
  start: async (acting, { values }) => {
    const anchorOn = text(values.Référence)
    const invoiceId = acting.invoiceOf(need(values.Facture, 'Facture'))
    await acting.call('workflows.start', {
      input: { invoiceId },
      key: invoiceId,
      workflow: need(values.Workflow, 'Workflow'),
      ...(anchorOn && { anchorOn }),
    })
    return { screen: 'parcours' }
  },
  stop: onRun('workflows.stop'),
  updateDraft: async (acting, request) => {
    await acting.call('invoicing.updateDraft', {
      ...invoiceBody(acting, request),
      invoiceId: rowId(request),
    })
    return { id: rowId(request), screen: 'factures' }
  },
  updateProduct: async (acting, request) => {
    await acting.call('catalog.updateProduct', {
      key: need(request.row.key, 'key'),
      name: need(request.values.Nom, 'Nom'),
    })
    return { id: rowId(request), screen: 'catalogue' }
  },
  updateQuoteDraft: async (acting, request) => {
    await acting.call('invoicing.updateQuoteDraft', {
      ...quoteBody(acting, request),
      quoteId: rowId(request),
    })
    return { id: rowId(request), screen: 'devis' }
  },
  void: async (acting, request) => {
    await acting.call('invoicing.void', {
      invoiceId: rowId(request),
      ...(request.values.releaseMoney === 'oui' && { releaseMoney: true }),
    })
    return { id: rowId(request), screen: 'factures' }
  },
}

export const perform = async (acting: Acting, request: Asked): Promise<Response> => {
  const gesture = GESTURES[request.action]
  if (!gesture) {
    return Response.json({ message: 'UNKNOWN_ACTION' }, { status: 404 })
  }
  try {
    return Response.json(await gesture(acting, request))
  } catch (error) {
    if (error instanceof AccessError) {
      return Response.json({ code: error.code, message: error.message }, { status: 404 })
    }
    if (
      error instanceof BillingError ||
      error instanceof ValidationError ||
      error instanceof z.ZodError
    ) {
      return Response.json({ message: error.message }, { status: 422 })
    }
    throw error
  }
}

type Labels = ReadonlyMap<string, string>

/** Ce que les formulaires nomment, retrouvé : `libellé → identifiant`. */
export const lookups = (
  people: readonly { readonly name: string; readonly ref: Ref }[],
  labels: {
    readonly invoices: Labels
    readonly payments: Labels
    readonly planIds: Labels
    readonly receipts: Labels
    readonly versions: Labels
  },
): Pick<Acting, 'invoiceOf' | 'paymentOf' | 'planIdOf' | 'planOf' | 'receiptOf' | 'refOf'> => {
  const refs = new Map(people.map((person) => [person.name, person.ref]))
  const from =
    (found: Labels) =>
    (label: string): string =>
      found.get(label) ?? label
  return {
    invoiceOf: from(labels.invoices),
    paymentOf: from(labels.payments),
    planIdOf: from(labels.planIds),
    planOf: from(labels.versions),
    receiptOf: from(labels.receipts),
    refOf: (name) => {
      const found = refs.get(name)
      if (!found) {
        throw new BillingError('CUSTOMER_UNKNOWN', name)
      }
      return found
    },
  }
}
