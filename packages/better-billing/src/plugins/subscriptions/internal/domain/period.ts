/** Les dates d'une période et le statut d'une souscription, sans base ni horloge. */
import { addDuration } from '../../../catalog/contract/calendar.js'
import type { Every } from '../../contract/schemas.js'

export const nextEnd = (from: string, every: Every, anchorDay: number): string =>
  addDuration(from, every, anchorDay)

export const statusAt = (paidUntil: string | null, at: Date): 'active' | 'expired' | 'pending' => {
  if (!paidUntil) {
    return 'pending'
  }
  return Date.parse(paidUntil) > at.getTime() ? 'active' : 'expired'
}
