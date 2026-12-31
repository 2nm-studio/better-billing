/** Le catalogue : des produits et ce qu'ils permettent. */
import type { MountOptions, SchemaOptions } from '../../core/index.js'
import { definePlugin } from '../../core/index.js'
import {
  addFeature,
  archiveProduct,
  catalogApi,
  createProduct,
  getProduct,
  getPublicProduct,
  listProducts,
  listPublicProducts,
  ProductArchived,
  ProductPublished,
  publishProduct,
  updateFeature,
  updateProduct,
} from './contract/index.js'
import * as use from './internal/products.js'
import { features, products } from './repository/tables.js'

const manage = { access: { action: 'catalog.manage' }, http: true } as const
const browse = { access: { action: 'catalog.browse' }, http: true } as const

const contract = catalogApi.define([
  createProduct,
  updateProduct,
  addFeature,
  updateFeature,
  publishProduct,
  archiveProduct,
  getProduct,
  listProducts,
  getPublicProduct,
  listPublicProducts,
  ProductPublished,
  ProductArchived,
])

export interface CatalogOptions extends MountOptions {
  /** La langue que tout nom de fonctionnalité doit porter ; `en` si absente. */
  readonly fallbackLocale?: string | undefined
}

export const catalog = <const Schema extends SchemaOptions = Record<never, never>>(
  options: CatalogOptions & {
    readonly schema?: Schema | undefined
  } = {},
) =>
  definePlugin(contract, {
    basePath: options.basePath,
    relativePath: options.relativePath,
    schema: options.schema,
    commands: {
      addFeature: {
        target: ({ productKey }) => ({ id: productKey, type: 'product' }),
        ...manage,
        handler: async (ctx, input) =>
          await use.addFeature(ctx, input, options.fallbackLocale ?? 'en'),
      },
      archiveProduct: {
        target: ({ key }) => ({ id: key, type: 'product' }),
        ...manage,
        handler: use.archiveProduct,
      },
      createProduct: {
        target: ({ key }) => ({ id: key, type: 'product' }),
        ...manage,
        handler: use.createProduct,
      },
      publishProduct: {
        target: ({ key }) => ({ id: key, type: 'product' }),
        ...manage,
        handler: use.publishProduct,
      },
      updateFeature: {
        target: ({ productKey }) => ({ id: productKey, type: 'product' }),
        ...manage,
        handler: async (ctx, input) =>
          await use.updateFeature(ctx, input, options.fallbackLocale ?? 'en'),
      },
      updateProduct: {
        target: ({ key }) => ({ id: key, type: 'product' }),
        ...manage,
        handler: use.updateProduct,
      },
    },
    queries: {
      getProduct: { ...manage, handler: use.getProduct },
      getPublicProduct: {
        ...browse,
        handler: async (ctx, input) => {
          const found = await use.getProduct(ctx, input)
          return found?.status === 'published' ? found : null
        },
      },
      listProducts: { ...manage, handler: use.listProducts },
      listPublicProducts: {
        ...browse,
        handler: (ctx, input) => use.listProducts(ctx, { ...input, status: 'published' }),
      },
    },
    tables: [products, features],
  })
