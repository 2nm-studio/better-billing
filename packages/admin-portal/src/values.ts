/** Ce que les formulaires envoient, lu avec prudence. */
import { BillingError } from '@2nm-studio/better-billing/core'
import type { Asked } from './actions.js'

export const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined

export const need = (value: unknown, label: string): string => {
  const given = text(value)
  if (given === undefined) {
    throw new BillingError('FIELD_REQUIRED', `FIELD_REQUIRED: ${label}`)
  }
  return given
}

export const numberOf = (value: unknown): number | undefined =>
  text(value) === undefined && typeof value !== 'number' ? undefined : Number(value)

export const rowId = ({ row }: Asked): string => need(row.id, 'id')
