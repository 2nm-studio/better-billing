/** Les pièces publiques du catalogue : ce qui existe à la vente. Ni prix, ni client. */
import { z } from 'zod'
import { contract } from '../../../core/index.js'
import { featureType } from './includes.js'

export * from './calendar.js'
export * from './includes.js'

export const catalogApi = contract('catalog', 1, {
  title: 'Catalogue',
  description: 'Les produits et ce qu’ils permettent.',
})

export const productKind = z.enum(['good', 'service'])
export const productStatus = z.enum(['draft', 'published', 'archived'])

const key = z.string().min(1)
const name = z.string().min(1)

export const feature = z.object({ key, type: featureType, unit: z.string().nullable() })

export const product = z.object({
  features: z.array(feature),
  id: z.string(),
  key,
  kind: productKind,
  name,
  status: productStatus,
})
export type Product = z.infer<typeof product>

const byKey = z.object({ key })

const page = z.object({
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).default(0),
  sortBy: z.enum(['createdAt', 'key', 'name']).default('createdAt'),
  sortDirection: z.enum(['asc', 'desc']).default('asc'),
})
const products = z.object({
  limit: z.number(),
  offset: z.number(),
  rows: z.array(product),
  total: z.number(),
})

export const createProduct = catalogApi.command('createProduct', {
  title: 'Créer un produit',
  input: z.object({ key, kind: productKind, name }),
  output: product,
})
export const updateProduct = catalogApi.command('updateProduct', {
  title: 'Modifier un produit',
  input: z.object({ key, name }),
  output: product,
})
export const addFeature = catalogApi.command('addFeature', {
  title: 'Ajouter une fonctionnalité',
  input: z.object({ key, productKey: key, type: featureType, unit: z.string().min(1).optional() }),
  output: product,
})
export const publishProduct = catalogApi.command('publishProduct', {
  title: 'Publier un produit',
  input: byKey,
  output: product,
})
export const archiveProduct = catalogApi.command('archiveProduct', {
  title: 'Archiver un produit',
  input: byKey,
  output: product,
})

export const getProduct = catalogApi.query('getProduct', {
  title: 'Lire un produit',
  input: byKey,
  output: product.nullable(),
})
export const listProducts = catalogApi.query('listProducts', {
  title: 'Lister les produits',
  input: page.extend({ kind: productKind.optional(), status: productStatus.optional() }),
  output: products,
})
export const getPublicProduct = catalogApi.query('getPublicProduct', {
  title: 'Lire un produit publié',
  input: byKey,
  output: product.nullable(),
})
export const listPublicProducts = catalogApi.query('listPublicProducts', {
  title: 'Lister les produits publiés',
  input: page.extend({ kind: productKind.optional() }),
  output: products,
})

const productData = z.object({ key, kind: productKind, productId: z.string() })

export const ProductPublished = catalogApi.event('ProductPublished', {
  title: 'Produit publié',
  data: productData,
  type: 'billing.product.published',
  version: 1,
})
export const ProductArchived = catalogApi.event('ProductArchived', {
  title: 'Produit archivé',
  data: productData,
  type: 'billing.product.archived',
  version: 1,
})
