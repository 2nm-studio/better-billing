import { afterEach, describe, expect, it } from 'vitest'
import { catalog } from '../src/plugins/catalog/index.js'
import { testBilling, testClock } from './kit/index.js'

const closers: (() => Promise<void>)[] = []

const start = async (fallbackLocale?: string) => {
  const kit = await testBilling({
    authorize: ({ action }) => action === 'catalog.browse',
    clock: testClock('2026-12-24T10:00:00Z'),
    plugins: [catalog({ fallbackLocale })],
  })
  closers.push(kit.close)
  return kit
}

afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()))
})

const payroll = { key: 'payroll', kind: 'service', name: 'Payroll' } as const

describe('catalog', () => {
  it('gives a key to one product only, even asked at the same instant', async () => {
    const { billing } = await start()

    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () => billing.catalog.createProduct(payroll)),
    )

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
    await expect(billing.catalog.listProducts({})).resolves.toMatchObject({ total: 1 })
  })

  it('describes a product and publishes it', async () => {
    const { billing, events } = await start()
    await billing.catalog.createProduct(payroll)
    await billing.catalog.addFeature({
      key: 'employees',
      productKey: 'payroll',
      type: 'capacity',
      unit: 'employee',
    })
    await billing.catalog.publishProduct({ key: 'payroll' })
    await billing.catalog.updateProduct({ key: 'payroll', name: 'Payroll Pro' })

    await expect(billing.catalog.getProduct({ key: 'payroll' })).resolves.toMatchObject({
      features: [{ key: 'employees', type: 'capacity', unit: 'employee' }],
      kind: 'service',
      name: 'Payroll Pro',
      status: 'published',
    })
    expect((await events()).map(({ type }) => type)).toEqual(['billing.product.published.v1'])
  })

  it('refuses a key used twice and a change to an archived product', async () => {
    const { billing } = await start()
    await billing.catalog.createProduct(payroll)
    await expect(billing.catalog.createProduct(payroll)).rejects.toMatchObject({
      code: 'PRODUCT_KEY_TAKEN',
    })
    const feature = { key: 'stamp', productKey: 'payroll', type: 'boolean' } as const
    await billing.catalog.addFeature(feature)
    await expect(billing.catalog.addFeature(feature)).rejects.toMatchObject({
      code: 'FEATURE_KEY_TAKEN',
    })
    await billing.catalog.archiveProduct({ key: 'payroll' })
    await expect(billing.catalog.publishProduct({ key: 'payroll' })).rejects.toMatchObject({
      code: 'PRODUCT_ARCHIVED',
    })
    await expect(billing.catalog.addFeature({ ...feature, key: 'qr' })).rejects.toMatchObject({
      code: 'PRODUCT_ARCHIVED',
    })
    await expect(
      billing.catalog.updateProduct({ key: 'nothing', name: 'x' }),
    ).rejects.toMatchObject({ code: 'PRODUCT_NOT_FOUND' })
  })

  it('shows only published products to the public', async () => {
    const { billing } = await start()
    await billing.catalog.createProduct(payroll)
    await billing.catalog.createProduct({ key: 'mug', kind: 'good', name: 'Mug' })
    await billing.catalog.publishProduct({ key: 'mug' })
    const visitor = billing.$as({ id: 'v', type: 'user' })

    await expect(visitor.catalog.listPublicProducts({})).resolves.toMatchObject({
      rows: [{ key: 'mug' }],
      total: 1,
    })
    await expect(visitor.catalog.getPublicProduct({ key: 'payroll' })).resolves.toBeNull()
    await expect(visitor.catalog.listProducts({})).rejects.toBeDefined()
    await expect(billing.catalog.listProducts({})).resolves.toMatchObject({ total: 2 })
  })
})

describe('the name of a feature', () => {
  const storage = { key: 'storage', productKey: 'payroll', type: 'capacity', unit: 'GB' } as const

  it('keeps one label per language', async () => {
    const { billing } = await start()
    await billing.catalog.createProduct(payroll)

    await billing.catalog.addFeature({ ...storage, name: { en: 'Storage', fr: 'Stockage' } })

    await expect(billing.catalog.getProduct({ key: 'payroll' })).resolves.toMatchObject({
      features: [{ key: 'storage', name: { en: 'Storage', fr: 'Stockage' } }],
    })
  })

  it('asks for the fallback language, english unless told otherwise', async () => {
    const { billing } = await start()
    await billing.catalog.createProduct(payroll)

    await expect(
      billing.catalog.addFeature({ ...storage, name: { fr: 'Stockage' } }),
    ).rejects.toMatchObject({ code: 'FEATURE_NAME_INVALID' })

    const french = await start('fr')
    await french.billing.catalog.createProduct(payroll)
    await expect(
      french.billing.catalog.addFeature({ ...storage, name: { fr: 'Stockage' } }),
    ).resolves.toMatchObject({ features: [{ name: { fr: 'Stockage' } }] })
  })

  it('stays empty when none is given', async () => {
    const { billing } = await start()
    await billing.catalog.createProduct(payroll)

    await expect(billing.catalog.addFeature(storage)).resolves.toMatchObject({
      features: [{ name: null }],
    })
  })

  it('renames a feature and changes its unit, never its key or type', async () => {
    const { billing } = await start()
    await billing.catalog.createProduct(payroll)
    const at = { key: 'seats', productKey: 'payroll' }
    await billing.catalog.addFeature({ ...at, type: 'capacity', unit: 'place' })
    await billing.catalog.publishProduct({ key: 'payroll' })
    const name = { en: 'Seats', fr: 'Places' }

    await expect(billing.catalog.updateFeature({ ...at, name })).resolves.toMatchObject({
      features: [{ key: 'seats', name, type: 'capacity', unit: 'place' }],
    })
    await expect(billing.catalog.updateFeature({ ...at, unit: null })).resolves.toMatchObject({
      features: [{ name, unit: null }],
    })
    await expect(
      billing.catalog.updateFeature({ ...at, name: { fr: 'Places' } }),
    ).rejects.toMatchObject({ code: 'FEATURE_NAME_INVALID' })
    await expect(billing.catalog.updateFeature({ ...at, key: 'nothing' })).rejects.toMatchObject({
      code: 'FEATURE_UNKNOWN',
    })
  })
})
