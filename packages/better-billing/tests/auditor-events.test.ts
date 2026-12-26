/** Les événements d'audit, désactivés par défaut et sans boucle (BB-32). */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { contract, definePlugin, on } from '../src/core/index.js'
import { AuditRecorded } from '../src/plugins/auditor/contract/index.js'
import type { AuditorOptions } from '../src/plugins/auditor/index.js'
import { auditor } from '../src/plugins/auditor/index.js'
import { archive, awa, bruno, invoicing, office, policy } from './authorization-fixtures.js'
import type { Kit } from './kit/index.js'
import { testBilling } from './kit/index.js'

const seen: string[] = []

/** Réagit à chaque événement d'audit par une action, elle aussi journalisée. */
const watcher = definePlugin(contract('watcher', 1).define([]), {
  on: [
    on(AuditRecorded, (_ctx, { data }) => {
      seen.push(`${data.operation} ${data.outcome}`)
      return Promise.resolve()
    }),
  ],
})

let kit: Kit<unknown> | undefined

afterEach(async () => {
  await kit?.close()
  kit = undefined
  seen.length = 0
  vi.restoreAllMocks()
})

const start = async (options: AuditorOptions) => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  const started = await testBilling({
    authorize: policy,
    plugins: [invoicing(), office(), archive(), auditor(options), watcher],
  })
  kit = started
  return started.billing
}

const settle = async (billing: Awaited<ReturnType<typeof start>>) => {
  await billing.$processEvents()
  await billing.$processEvents()
  await billing.$processEvents()
}

describe('audit events', () => {
  it('publishes nothing unless asked', async () => {
    const billing = await start({})
    await billing.invoicing.create(awa.id)
    await settle(billing)

    expect(seen).toEqual([])
  })

  it('never publishes what the library does in reaction', async () => {
    const billing = await start({ publish: {} })
    await billing.invoicing.create(awa.id)
    await settle(billing)

    expect(seen).toEqual(['invoicing.create done'])
  })

  it('publishes only the outcomes asked for', async () => {
    const billing = await start({ publish: { outcomes: ['refused'] } })
    const id = await billing.invoicing.create(awa.id)
    await expect(billing.$as(bruno).invoicing.get(id)).rejects.toThrow('ACCESS_DENIED')
    await settle(billing)

    expect(seen).toEqual(['invoicing.get refused'])
  })
})
