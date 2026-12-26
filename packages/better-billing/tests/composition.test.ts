import { describe, expect, it } from 'vitest'
import { contract, createBilling, definePlugin, on } from '../src/core/index.js'
import { amount, noDatabase, text } from './fixtures.js'

const paymentsApi = contract('payments', 1)
const createPayment = paymentsApi.command('create', { input: amount, output: text })
const PaymentConfirmed = paymentsApi.event('PaymentConfirmed', {
  type: 'billing.payment.confirmed',
  version: 1,
  data: text,
})
const provider = paymentsApi.slot('provider', { collect: { input: amount, output: text } })
const paymentsContract = paymentsApi.define([createPayment, PaymentConfirmed, provider])

const ordersApi = contract('orders', 1)
const checkout = ordersApi.command('checkout', { input: amount, output: text })
const ordersContract = ordersApi.define([checkout])

const payments = (providers: ReturnType<typeof provider.fill>[] = []) =>
  definePlugin(paymentsContract, {
    commands: {
      create: {
        handler: async (ctx, value) => {
          const [first] = ctx.slot(provider).values()
          return first ? await first.collect(value) : `paid ${value}`
        },
      },
    },
    slots: { provider: providers },
  })

const orders = () =>
  definePlugin(ordersContract, {
    requires: [createPayment],
    commands: {
      checkout: { handler: async (ctx, value) => await ctx.use(createPayment)(value) },
    },
  })

const lonely = (handler: () => string = () => 'done') => {
  const api = contract('lonely', 1)
  const ping = api.query('ping', { input: text, output: text })
  return definePlugin(api.define([ping]), { queries: { ping: { handler } } })
}

const ignore = (): void => {
  // Les événements ne sont pas encore livrés.
}

const refusal = (code: string) => expect.objectContaining({ code })

describe('composition', () => {
  it('calls a typed function under its plugin, without HTTP', async () => {
    const billing = createBilling({ database: noDatabase, plugins: [payments()] })
    await expect(billing.payments.create(5)).resolves.toBe('paid 5')
    expect(Object.keys(billing)).toEqual([
      'payments',
      '$runTask',
      '$schedule',
      '$tasks',
      '$as',
      '$authorize',
      '$handler',
      '$processEvents',
      '$registry',
    ])
    expect(billing).not.toHaveProperty('create')
  })

  it('lets a plugin call a declared operation of another', async () => {
    const billing = createBilling({ database: noDatabase, plugins: [orders(), payments()] })
    await expect(billing.orders.checkout(3)).resolves.toBe('paid 3')
  })

  it('does not depend on the order of the list', () => {
    const a = createBilling({ database: noDatabase, plugins: [orders(), payments()] })
    const b = createBilling({ database: noDatabase, plugins: [payments(), orders()] })
    expect(a.$registry.plugins).toEqual(['payments', 'orders'])
    expect(b.$registry.plugins).toEqual(a.$registry.plugins)
  })

  it('registers operations and events, and cannot be modified', () => {
    const { $registry } = createBilling({ database: noDatabase, plugins: [payments()] })
    expect([...$registry.operations.keys()]).toEqual(['payments.create'])
    expect([...$registry.events.keys()]).toEqual(['billing.payment.confirmed@1'])
    expect(Object.isFrozen($registry)).toBe(true)
  })

  it('registers a listener only when the announcing plugin is composed', () => {
    const api = contract('invoicing', 1)
    const invoicing = definePlugin(api.define([]), { on: [on(PaymentConfirmed, ignore)] })
    expect(
      createBilling({ database: noDatabase, plugins: [invoicing] }).$registry.listeners,
    ).toEqual([])
    expect(
      createBilling({ database: noDatabase, plugins: [invoicing, payments()] }).$registry.listeners,
    ).toMatchObject([{ plugin: 'invoicing', event: 'billing.payment.confirmed@1' }])
  })

  it('rejects an invalid input before the handler runs', async () => {
    let runs = 0
    const billing = createBilling({
      database: noDatabase,
      plugins: [
        lonely(() => {
          runs += 1
          return 'done'
        }),
      ],
    })
    // @ts-expect-error a number is not a text
    await expect(billing.lonely.ping(1)).rejects.toEqual(refusal('INPUT_INVALID'))
    expect(runs).toBe(0)
  })

  it('rejects an invalid output', async () => {
    const api = contract('broken', 1)
    const read = api.query('read', { input: text, output: text })
    const billing = createBilling({
      // @ts-expect-error the handler returns a number
      plugins: [definePlugin(api.define([read]), { queries: { read: { handler: () => 1 } } })],
    })
    await expect(billing.broken.read('x')).rejects.toEqual(refusal('OUTPUT_INVALID'))
  })

  it('refuses an undeclared call and returns undefined for an absent optional one', async () => {
    const api = contract('curious', 1)
    const look = api.query('look', { input: text, output: text })
    const curious = definePlugin(api.define([look]), {
      optional: [createPayment],
      queries: {
        look: { handler: (ctx) => (ctx.use(createPayment) === undefined ? 'absent' : 'present') },
      },
    })
    await expect(
      createBilling({ database: noDatabase, plugins: [curious] }).curious.look('x'),
    ).resolves.toBe('absent')

    const rude = definePlugin(api.define([look]), {
      // @ts-expect-error createPayment is not declared
      queries: { look: { handler: (ctx) => String(ctx.use(createPayment)) } },
    })
    await expect(
      createBilling({ database: noDatabase, plugins: [rude, payments()] }).curious.look('x'),
    ).rejects.toEqual(refusal('DEPENDENCY_UNDECLARED'))
  })
})

describe('slots', () => {
  it('gives the owner the fillers it received', async () => {
    const manual = provider.fill('manual', { collect: (value) => `manual ${value}` })
    const billing = createBilling({ database: noDatabase, plugins: [payments([manual])] })
    await expect(billing.payments.create(2)).resolves.toBe('manual 2')
    expect(billing).not.toHaveProperty('manual')
  })

  it('refuses a filler that misses an operation', () => {
    // @ts-expect-error collect is required by the slot
    const empty = provider.fill('empty', {})
    expect(() => createBilling({ database: noDatabase, plugins: [payments([empty])] })).toThrow(
      refusal('SLOT_FILLER_INVALID'),
    )
  })

  it('refuses two instances with the same id', () => {
    const manual = provider.fill('manual', { collect: () => 'ok' })
    expect(() =>
      createBilling({ database: noDatabase, plugins: [payments([manual, manual])] }),
    ).toThrow(refusal('SLOT_INSTANCE_DUPLICATE'))
  })
})

describe('startup refusals', () => {
  const named = (id: string) => definePlugin(contract(id, 1).define([]), {})

  it('PLUGIN_ID_INVALID', () => {
    expect(() => createBilling({ database: noDatabase, plugins: [named('$core')] })).toThrow(
      refusal('PLUGIN_ID_INVALID'),
    )
  })

  it('PLUGIN_ID_DUPLICATE', () => {
    expect(() =>
      createBilling({ database: noDatabase, plugins: [named('twin'), named('twin')] }),
    ).toThrow(refusal('PLUGIN_ID_DUPLICATE'))
  })

  it('DEPENDENCY_MISSING', () => {
    // @ts-expect-error payments is required and not composed
    expect(() => createBilling({ database: noDatabase, plugins: [orders()] })).toThrow(
      refusal('DEPENDENCY_MISSING'),
    )
  })

  it('DEPENDENCY_VERSION_MISMATCH', () => {
    const next = definePlugin(contract('payments', 2).define([]), {})
    // @ts-expect-error orders needs payments version 1
    expect(() => createBilling({ database: noDatabase, plugins: [orders(), next] })).toThrow(
      refusal('DEPENDENCY_VERSION_MISMATCH'),
    )
  })

  const left = contract('left', 1)
  const right = contract('right', 1)
  const LeftDone = left.event('LeftDone', { type: 'left.done', version: 1, data: text })
  const RightDone = right.event('RightDone', { type: 'right.done', version: 1, data: text })

  it('DEPENDENCY_CYCLE', () => {
    const leftRun = left.command('run', { input: text, output: text })
    const rightRun = right.command('run', { input: text, output: text })
    const commands = { run: { handler: () => 'done' } }
    const plugins = [
      definePlugin(left.define([leftRun]), { commands, requires: [rightRun] }),
      definePlugin(right.define([rightRun]), { commands, requires: [leftRun] }),
    ]
    expect(() => createBilling({ plugins })).toThrow(refusal('DEPENDENCY_CYCLE'))
  })

  it('accepts two plugins that listen to each other', () => {
    const plugins = [
      definePlugin(left.define([LeftDone]), { on: [on(RightDone, ignore)] }),
      definePlugin(right.define([RightDone]), { on: [on(LeftDone, ignore)] }),
    ]
    const billing = createBilling({ database: noDatabase, plugins })
    expect(billing.$registry.listeners).toHaveLength(2)
  })

  it('LISTENER_DUPLICATE', () => {
    const plugins = [
      definePlugin(left.define([LeftDone]), {}),
      definePlugin(right.define([]), { on: [on(LeftDone, ignore), on(LeftDone, ignore)] }),
    ]
    expect(() => createBilling({ database: noDatabase, plugins })).toThrow(
      refusal('LISTENER_DUPLICATE'),
    )
  })

  it.each([[[]], [[0]], [[10, -1]], [[Number.POSITIVE_INFINITY]]])(
    'RETRY_DELAYS_INVALID for %j',
    (retryDelays) => {
      expect(() => createBilling({ advanced: { events: { retryDelays } }, plugins: [] })).toThrow(
        refusal('RETRY_DELAYS_INVALID'),
      )
    },
  )

  it('OPERATION_NAME_CONFLICT', () => {
    const api = contract('clash', 1)
    const write = api.command('same', { input: text, output: text })
    const read = api.query('same', { input: text, output: text })
    const clash = definePlugin(api.define([write, read]), {
      commands: { same: { handler: () => 'a' } },
      queries: { same: { handler: () => 'b' } },
    })
    expect(() => createBilling({ database: noDatabase, plugins: [clash] })).toThrow(
      refusal('OPERATION_NAME_CONFLICT'),
    )
  })

  it('OPERATION_HANDLER_MISSING', () => {
    // @ts-expect-error the handler of create is missing
    const hollow = definePlugin(paymentsContract, {})
    expect(() => createBilling({ database: noDatabase, plugins: [hollow] })).toThrow(
      refusal('OPERATION_HANDLER_MISSING'),
    )
  })

  it('EVENT_TYPE_DUPLICATE', () => {
    const copy = (id: string) => {
      const api = contract(id, 1)
      const Done = api.event('Done', { type: 'billing.done', version: 1, data: text })
      return definePlugin(api.define([Done]), {})
    }
    expect(() =>
      createBilling({ database: noDatabase, plugins: [copy('one'), copy('two')] }),
    ).toThrow(refusal('EVENT_TYPE_DUPLICATE'))
  })
})
