/** Les deux tables du catalogue. */
import { field } from '../../../core/index.js'
import { catalogApi } from '../contract/index.js'

export const products = catalogApi.table('billing_products', {
  createdAt: field.timestamp(),
  id: field.id(),
  key: field.string({ unique: true }),
  kind: field.enum(['good', 'service']),
  name: field.string(),
  status: field.enum(['draft', 'published', 'archived'], { index: true }),
  updatedAt: field.timestamp(),
})

export const features = catalogApi.table(
  'billing_features',
  {
    createdAt: field.timestamp(),
    id: field.id(),
    key: field.string(),
    /** Le libellé par langue, en JSON. */
    name: field.string().optional(),
    productId: field.string({
      index: true,
      references: { field: 'id', model: 'billing_products', onDelete: 'restrict' },
    }),
    type: field.enum(['boolean', 'capacity', 'consumable', 'value']),
    unit: field.string().optional(),
  },
  { indexes: [{ fields: ['productId', 'key'], unique: true }] },
)
