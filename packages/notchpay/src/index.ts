/**
 * Notch Pay : Orange Money et MTN MoMo au Cameroun, en paiement direct. Sans le
 * plugin `webhooks`, la tâche `payments.verify` demande l'état.
 */
import { BillingError } from '@2nm-studio/better-billing/core'
import type {
  AskedStart,
  CurrencyPolicy,
  ProviderState,
  ProviderWebhook,
} from '@2nm-studio/better-billing/payments/contract'
import {
  checkReference,
  checkSignature,
  paymentProvider,
} from '@2nm-studio/better-billing/payments/contract'
import type { Parsed, Webhook } from '@2nm-studio/better-billing/webhooks/contract'
import { defineWebhook } from '@2nm-studio/better-billing/webhooks/contract'
import { mtnMomo, notchPay, orangeMoney } from './logos.js'

const METHODS = {
  mtn_momo_cm: { channel: 'cm.mtn', label: 'MTN MoMo', logo: mtnMomo },
  orange_money_cm: { channel: 'cm.orange', label: 'Orange Money', logo: orangeMoney },
} as const

export type NotchPayMethod = keyof typeof METHODS

const MIN = 100
const MAX = 5_000_000

export interface NotchPayOptions {
  readonly apiUrl?: string | undefined
  /** La pastille de ses boutons : « Démo », pour un second compte. */
  readonly badge?: string | undefined
  /** Où Notch Pay renvoie le payeur. */
  readonly callbackUrl?: string | undefined
  readonly currencyPolicy?: CurrencyPolicy | undefined
  /** Ce que vous savez du payeur : Notch Pay peut exiger son adresse. */
  readonly customer?: ((payer: AskedStart['payer']) => Customer | Promise<Customer>) | undefined
  /** Une demande sans réponse expire ; 30 minutes par défaut, 5 au moins. */
  readonly expiresAfterMinutes?: number | undefined
  readonly fetch?: ((url: string, init: RequestInit) => Promise<Response>) | undefined
  readonly methods?: readonly NotchPayMethod[] | undefined
  /** La clé privée (`X-Grant`), si votre compte la demande. */
  readonly privateKey?: string | undefined
  /** `pk_test_…` en bac à sable, `pk_live_…` ensuite. */
  readonly publicKey: string
  /**
   * La clé de signature des webhooks (« Hash Key ») : avec elle, déclarez chez
   * Notch Pay `basePath/webhooks/payments/identifiant`. Deux pendant une rotation.
   */
  readonly webhookHashKey?: string | readonly string[] | undefined
}

export interface Customer {
  readonly email?: string | undefined
  readonly name?: string | undefined
}

interface Transaction {
  readonly amount?: number
  readonly currency?: string
  readonly reference?: string
  readonly status?: string
}

const TIMEOUT_MS = 20_000

/** Un refus `4xx` : Notch Pay n'a rien débité. */
const refusalOf = (status: number, message: string): BillingError => {
  if (status === 401 || status === 403) {
    console.error('better-billing: Notch Pay refused the keys', { status })
    return new BillingError('PROVIDER_MISCONFIGURED', 'PROVIDER_MISCONFIGURED: notchpay')
  }
  if (status === 429) {
    return new BillingError('PROVIDER_BUSY', 'PROVIDER_BUSY: retry in a moment')
  }
  return new BillingError('PAYMENT_REFUSED', `PAYMENT_REFUSED: ${message}`)
}

const api =
  ({
    apiUrl = 'https://api.notchpay.co',
    fetch: send = fetch,
    privateKey,
    publicKey,
  }: NotchPayOptions) =>
  async (method: 'GET' | 'POST' | 'PUT', path: string, body?: object) => {
    const response = await send(`${apiUrl}/${path}`, {
      body: body ? JSON.stringify(body) : null,
      headers: {
        accept: 'application/json',
        authorization: publicKey,
        'content-type': 'application/json',
        ...(privateKey ? { 'x-grant': privateKey } : {}),
      },
      method,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const answer = await response.json().catch(() => null)
    if (response.status >= 400 && response.status < 500) {
      throw refusalOf(response.status, answer?.message ?? `HTTP ${response.status}`)
    }
    if (!response.ok) {
      throw new Error(`Notch Pay answered ${response.status}`)
    }
    return (answer?.transaction ?? {}) as Transaction
  }

const HEX_PAIR = /[0-9a-f]{2}/giu

/** HMAC-SHA256 du corps brut ; `crypto.subtle.verify` compare à temps constant. */
const webhookOf = (keys: readonly string[]): ProviderWebhook => {
  const signedWith = async (key: string, signature: Uint8Array<ArrayBuffer>, body: string) => {
    const encoder = new TextEncoder()
    const secret = await crypto.subtle.importKey(
      'raw',
      encoder.encode(key),
      { hash: 'SHA-256', name: 'HMAC' },
      false,
      ['verify'],
    )
    return await crypto.subtle.verify('HMAC', secret, signature, encoder.encode(body))
  }
  return {
    verify: async ({ body, headers }) => {
      const pairs = headers['x-notch-signature']?.match(HEX_PAIR) ?? []
      const signature = new Uint8Array(pairs.map((pair) => Number.parseInt(pair, 16)))
      const results = await Promise.all(keys.map((key) => signedWith(key, signature, body)))
      return results.includes(true)
    },
  }
}

const referenceOf = (body: string) => {
  const sent = JSON.parse(body)
  const reference = (sent.data?.transaction ?? sent.data ?? sent.transaction)?.reference
  if (typeof reference !== 'string') {
    throw new TypeError('Notch Pay sent no reference')
  }
  return { id: sent.id as unknown, reference }
}

/**
 * Le point de réception d'un compte Notch Pay, à donner à `webhooks({ receives })`.
 * `id` est celui du prestataire dans `payments`.
 */
export const notchPayWebhook = ({
  id = 'notchpay',
  path = `payments/${id}`,
}: {
  readonly id?: string | undefined
  readonly path?: string | undefined
} = {}): Webhook<readonly [typeof checkSignature, typeof checkReference]> =>
  defineWebhook({
    handle: async (ctx, { data }: Parsed<{ readonly reference: string }>) => {
      await ctx.use(checkReference)({ provider: id, reference: data.reference })
    },
    id,
    parse: async ({ body }) => {
      const sent = referenceOf(body)
      // Sans identifiant d'événement, le corps lui-même en tient lieu.
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))
      const fallback = [...new Uint8Array(digest)]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('')
      return { data: { reference: sent.reference }, id: String(sent.id ?? fallback) }
    },
    path,
    uses: [checkSignature, checkReference] as const,
    verify: async (ctx, incoming) =>
      (await ctx.use(checkSignature)({ ...incoming, provider: id })) === true,
  })

const build = <const Id extends string>(id: Id, options: NotchPayOptions) => {
  const {
    badge,
    callbackUrl,
    currencyPolicy,
    customer,
    expiresAfterMinutes,
    webhookHashKey,
    methods = ['orange_money_cm', 'mtn_momo_cm'],
  } = options
  const request = api(options)

  const start = async ({ amountMinor, attemptId, currency, fields, method, payer }: AskedStart) => {
    const { phone: typed = '' } = fields
    const phone = typed.trim()
    if (!phone) {
      throw new BillingError('PHONE_REQUIRED', `PHONE_REQUIRED: ${method}`)
    }
    const { reference } = await request('POST', 'payments', {
      amount: amountMinor,
      currency,
      customer: { ...(await customer?.(payer)), phone },
      reference: attemptId,
      ...(callbackUrl ? { callback: callbackUrl } : {}),
    })
    if (!reference) {
      throw new Error('Notch Pay gave no reference')
    }
    try {
      await request('PUT', `payments/${encodeURIComponent(reference)}`, {
        channel: METHODS[method as NotchPayMethod].channel,
        data: { phone },
      })
    } catch (error) {
      if (error instanceof BillingError) {
        throw error
      }
      // Pas de réponse : le débit a pu partir. La tentative reste ouverte.
      console.error('better-billing: Notch Pay charge unanswered', { attemptId, error })
    }
    return { providerStatus: 'processing', reference }
  }

  const status = async ({ reference }: { reference: string }): Promise<ProviderState> => {
    const found = await request('GET', `payments/${encodeURIComponent(reference)}`)
    return {
      amountMinor: found.amount,
      currency: found.currency,
      providerStatus: found.status ?? 'pending',
    }
  }

  return paymentProvider.fill(id, {
    details: {
      checkout: {
        attempt: { opening: 'created', refused: 'failed' },
        methods: () =>
          methods.map((method) => ({
            ...(badge ? { badge } : {}),
            country: 'CM',
            family: 'mobile_money' as const,
            label: METHODS[method].label,
            logo: METHODS[method].logo,
            maxMinor: MAX,
            method,
            minMinor: MIN,
            via: 'via Notch Pay',
            viaLogo: notchPay,
          })),
        options: ({ amountMinor }) =>
          amountMinor < MIN || amountMinor > MAX
            ? []
            : methods.map((method) => ({
                ...(badge ? { badge } : {}),
                country: 'CM',
                family: 'mobile_money' as const,
                fields: [{ label: `Numéro ${METHODS[method].label}`, name: 'phone' }],
                instructions: {
                  format: 'text' as const,
                  value:
                    'Vous recevrez une demande sur votre téléphone. Validez-la avec votre code.',
                },
                label: METHODS[method].label,
                logo: METHODS[method].logo,
                method,
                via: 'via Notch Pay',
                viaLogo: notchPay,
              })),
        start,
      },
      currencies: ['XAF'],
      currencyPolicy,
      expiry: { afterMinutes: expiresAfterMinutes, defaultMinutes: 30, minimumMinutes: 5 },
      states: {
        canceled: 'failed',
        complete: 'succeeded',
        created: 'initiated',
        expired: 'failed',
        failed: 'failed',
        pending: 'processing',
        processing: 'processing',
      },
      status,
      webhook: webhookHashKey ? webhookOf([webhookHashKey].flat()) : undefined,
    },
  })
}

/** `notchpay` par défaut ; un autre identifiant pour un second compte. */
export function notchPayProvider(
  options: NotchPayOptions & { readonly id?: undefined },
): ReturnType<typeof build<'notchpay'>>
export function notchPayProvider<const Id extends string>(
  options: NotchPayOptions & { readonly id: Id },
): ReturnType<typeof build<Id>>
export function notchPayProvider(
  options: NotchPayOptions & { readonly id?: string | undefined },
): object {
  return build(options.id ?? 'notchpay', options)
}
