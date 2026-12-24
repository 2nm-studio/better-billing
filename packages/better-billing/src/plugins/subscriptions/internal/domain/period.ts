/** Les dates d'une période et le statut d'une souscription, sans base ni horloge. */
import type { Every } from '../../contract/schemas.js'

const DAY = 86_400_000
const DAYS_IN_WEEK = 7
const MONTHS_IN_YEAR = 12

/** Le même jour du mois que la première période, ou le dernier jour d'un mois plus court. */
const addMonths = (from: Date, months: number, anchorDay: number): Date => {
  const to = new Date(from)
  to.setUTCDate(1)
  to.setUTCMonth(to.getUTCMonth() + months)
  const last = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() + 1, 0)).getUTCDate()
  to.setUTCDate(Math.min(anchorDay, last))
  return to
}

export const nextEnd = (from: string, { count, unit }: Every, anchorDay: number): string => {
  const start = new Date(from)
  if (unit === 'day' || unit === 'week') {
    const days = unit === 'week' ? count * DAYS_IN_WEEK : count
    return new Date(start.getTime() + days * DAY).toISOString()
  }
  const months = unit === 'year' ? count * MONTHS_IN_YEAR : count
  return addMonths(start, months, anchorDay).toISOString()
}

export const statusAt = (paidUntil: string | null, at: Date): 'active' | 'expired' | 'pending' => {
  if (!paidUntil) {
    return 'pending'
  }
  return Date.parse(paidUntil) > at.getTime() ? 'active' : 'expired'
}
