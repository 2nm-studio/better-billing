/** Créer, compléter et lire les produits. */
import type { Context, QueryContext, Row } from '../../../core/index.js'
import { BillingError } from '../../../core/index.js'
import type { FeatureType, Product } from '../contract/index.js'
import { featureName, ProductArchived, ProductPublished } from '../contract/index.js'
import { features, products } from '../repository/tables.js'

/** Au-delà, un produit ne se lit plus. */
const FEATURES = 200

type ProductRow = Row<(typeof products)['fields']>

const refusal = (code: string, detail: string): BillingError =>
  new BillingError(code, `${code}: ${detail}`)

const viewOf = async (db: QueryContext['db'], row: ProductRow): Promise<Product> => {
  const rows = await db.list(features, {
    limit: FEATURES,
    sortBy: { direction: 'asc', field: 'key' },
    where: { productId: row.id },
  })
  return {
    features: rows.map(({ key, name, type, unit }) => ({
      key,
      name: name ? featureName.parse(JSON.parse(name)) : null,
      type,
      unit,
    })),
    id: row.id,
    key: row.key,
    kind: row.kind,
    name: row.name,
    status: row.status,
  }
}

const present = async (db: QueryContext['db'], key: string): Promise<ProductRow> => {
  const row = await db.find(products, { key })
  if (!row) {
    throw refusal('PRODUCT_NOT_FOUND', key)
  }
  return row
}

const open = async (db: QueryContext['db'], key: string): Promise<ProductRow> => {
  const row = await present(db, key)
  if (row.status === 'archived') {
    throw refusal('PRODUCT_ARCHIVED', key)
  }
  return row
}

export const createProduct = async (
  ctx: Context,
  input: { readonly key: string; readonly kind: 'good' | 'service'; readonly name: string },
) => {
  const at = ctx.now().toISOString()
  return await ctx.transaction(async (tx) => {
    if (await tx.find(products, { key: input.key })) {
      throw refusal('PRODUCT_KEY_TAKEN', input.key)
    }
    const row = await tx.create(products, {
      createdAt: at,
      key: input.key,
      kind: input.kind,
      name: input.name,
      status: 'draft',
      updatedAt: at,
    })
    return await viewOf(tx, row)
  })
}

export const updateProduct = async (
  ctx: Context,
  { key, name }: { readonly key: string; readonly name: string },
) =>
  await ctx.transaction(async (tx) => {
    const row = await open(tx, key)
    await tx.updateMany(products, {
      set: { name, updatedAt: ctx.now().toISOString() },
      where: { id: row.id },
    })
    return await viewOf(tx, { ...row, name })
  })

export const addFeature = async (
  ctx: Context,
  input: {
    readonly key: string
    readonly name?: Readonly<Record<string, string>> | undefined
    readonly productKey: string
    readonly type: FeatureType
    readonly unit?: string | undefined
  },
  fallbackLocale: string,
) => {
  if (input.name && !input.name[fallbackLocale]) {
    throw refusal('FEATURE_NAME_INVALID', `${input.key} has no ${fallbackLocale} name`)
  }
  return await ctx.transaction(async (tx) => {
    const row = await open(tx, input.productKey)
    if (await tx.find(features, { key: input.key, productId: row.id })) {
      throw refusal('FEATURE_KEY_TAKEN', `${input.productKey}.${input.key}`)
    }
    await tx.create(features, {
      createdAt: ctx.now().toISOString(),
      key: input.key,
      name: input.name ? JSON.stringify(input.name) : null,
      productId: row.id,
      type: input.type,
      unit: input.unit ?? null,
    })
    return await viewOf(tx, row)
  })
}

export const updateFeature = async (
  ctx: Context,
  input: {
    readonly key: string
    readonly name?: Readonly<Record<string, string>> | null | undefined
    readonly productKey: string
    readonly unit?: string | null | undefined
  },
  fallbackLocale: string,
) => {
  if (input.name && !input.name[fallbackLocale]) {
    throw refusal('FEATURE_NAME_INVALID', `${input.key} has no ${fallbackLocale} name`)
  }
  return await ctx.transaction(async (tx) => {
    const row = await open(tx, input.productKey)
    const where = { key: input.key, productId: row.id }
    const found = await tx.find(features, where)
    if (!found) {
      throw refusal('FEATURE_UNKNOWN', `${input.productKey}.${input.key}`)
    }
    const { name, unit } = input
    const set = {
      ...(name !== undefined && { name: name ? JSON.stringify(name) : null }),
      ...(unit !== undefined && { unit }),
    }
    if (Object.keys(set).length > 0) {
      await tx.updateMany(features, { set, where: { id: found.id } })
    }
    return await viewOf(tx, row)
  })
}

const moveTo = async (ctx: Context, key: string, status: 'archived' | 'published') =>
  await ctx.transaction(async (tx) => {
    const found = await present(tx, key)
    if (found.status === status) {
      return await viewOf(tx, found)
    }
    const row = await open(tx, key)
    await tx.updateMany(products, {
      set: { status, updatedAt: ctx.now().toISOString() },
      where: { id: row.id },
    })
    await tx.publish(
      status === 'published' ? ProductPublished : ProductArchived,
      { key, kind: row.kind, productId: row.id },
      { subject: `product/${row.id}` },
    )
    return await viewOf(tx, { ...row, status })
  })

export const publishProduct = async (ctx: Context, { key }: { readonly key: string }) =>
  await moveTo(ctx, key, 'published')

export const archiveProduct = async (ctx: Context, { key }: { readonly key: string }) =>
  await moveTo(ctx, key, 'archived')

export const getProduct = async (ctx: QueryContext, { key }: { readonly key: string }) => {
  const row = await ctx.db.find(products, { key })
  return row ? await viewOf(ctx.db, row) : null
}

export const listProducts = async (
  ctx: QueryContext,
  input: {
    readonly kind?: 'good' | 'service' | undefined
    readonly limit: number
    readonly offset: number
    readonly sortBy: 'createdAt' | 'key' | 'name'
    readonly sortDirection: 'asc' | 'desc'
    readonly status?: 'archived' | 'draft' | 'published' | undefined
  },
) => {
  const { kind, limit, offset, sortBy, sortDirection, status } = input
  const where = { ...(kind && { kind }), ...(status && { status }) }
  const rows = await ctx.db.list(products, {
    limit,
    offset,
    sortBy: { direction: sortDirection, field: sortBy },
    where,
  })
  return {
    limit,
    offset,
    rows: await Promise.all(rows.map((row) => viewOf(ctx.db, row))),
    total: await ctx.db.count(products, where),
  }
}
