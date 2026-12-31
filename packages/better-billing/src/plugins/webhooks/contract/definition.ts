/** Un point de réception : où un service appelle, comment le croire, quoi en faire. */
import type { Context, EventDefinition, Operation } from '../../../core/index.js'
import { BillingError } from '../../../core/index.js'

export type Dependency = Operation | EventDefinition

export interface Incoming {
  readonly body: string
  /** Noms en minuscules. */
  readonly headers: Readonly<Record<string, string>>
  readonly method: string
  readonly url: string
}

/** Ce que `handle` dit : ce que nous notons, et ce que le service reçoit. */
export interface Reply {
  readonly body?: string | object | undefined
  readonly contentType?: string | undefined
  readonly status: 'processed' | 'failed'
  /** 200 sans rien dire. */
  readonly statusCode?: number | undefined
}

/** `id` sert à reconnaître un doublon. */
export interface Parsed<Data> {
  readonly data: Data
  readonly id: string
}

export interface WebhookContext<Uses = Dependency> {
  readonly now: () => Date
  readonly use: Context<Uses>['use']
}

/** Forme stockée : `defineWebhook` vérifie les types précis. */
export interface Webhook<Uses extends readonly Dependency[] = readonly Dependency[]> {
  readonly description?: string | undefined
  readonly handle: (context: never, event: never) => unknown
  readonly id: string
  readonly parse: (incoming: Incoming) => Parsed<unknown> | Promise<Parsed<unknown>>
  /** Sous l'adresse du plugin `webhooks`. */
  readonly path: string
  readonly title: string
  readonly uses: Uses
  readonly verify: (context: never, incoming: Incoming) => boolean | Promise<boolean>
}

const PATH = /^[A-Za-z0-9_.~-]+(?:\/[A-Za-z0-9_.~-]+)*$/u

export const defineWebhook = <
  Data,
  const Uses extends readonly Dependency[] = readonly [],
>(definition: {
  readonly description?: string | undefined
  readonly handle: (
    context: WebhookContext<Uses[number]>,
    event: Parsed<Data>,
  ) => Reply | undefined | Promise<Reply | undefined> | Promise<void>
  readonly id: string
  readonly parse: (incoming: Incoming) => Parsed<Data> | Promise<Parsed<Data>>
  readonly path: string
  readonly title?: string | undefined
  readonly uses?: Uses
  readonly verify: (
    context: WebhookContext<Uses[number]>,
    incoming: Incoming,
  ) => boolean | Promise<boolean>
}): Webhook<Uses> => {
  const { description, handle, id, parse, path, verify } = definition
  if (!PATH.test(path)) {
    throw new BillingError('WEBHOOK_INVALID', `webhook ${id} has an unreadable path "${path}"`)
  }
  return Object.freeze({
    description,
    handle,
    id,
    parse,
    path,
    title: definition.title ?? `Webhook ${id}`,
    uses: definition.uses ?? ([] as readonly Dependency[] as Uses),
    verify,
  })
}
