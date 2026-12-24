/** Les fenêtres de remise à zéro, sans base ni horloge. */
import { addDuration } from '../../../catalog/contract/calendar.js'
import type { ResetUnit } from '../../../catalog/contract/includes.js'

export interface Window {
  readonly end: string | null
  readonly start: string
}

/** La part d'une fenêtre qu'un droit couvre. */
export interface Part {
  readonly length: number
  readonly overlap: number
}

const WHOLE: Part = { length: 1, overlap: 1 }
/** Une fenêtre par jour pendant cent ans. */
const WINDOWS = 36_600

const boundary = (anchor: string, unit: ResetUnit, index: number): string =>
  addDuration(anchor, { count: index, unit }, new Date(anchor).getUTCDate())

/** La fenêtre qui contient `at`. Sans remise à zéro, c'est le droit entier. */
export const windowAt = (
  anchor: string,
  reset: ResetUnit | null,
  at: string,
  endsAt: string | null,
): Window => {
  if (!reset) {
    return { end: endsAt, start: anchor }
  }
  let index = 1
  while (boundary(anchor, reset, index) <= at && index < WINDOWS) {
    index += 1
  }
  return { end: boundary(anchor, reset, index), start: boundary(anchor, reset, index - 1) }
}

/** Une fenêtre entamée, ou coupée par la fin du droit, compte pour ce qu'il en reste. */
export const partOf = (
  { end, start }: Window,
  grant: { readonly endsAt: string | null; readonly startsAt: string },
): Part => {
  if (!end) {
    return WHOLE
  }
  const from = Date.parse(start)
  const to = Date.parse(end)
  const covered =
    Math.min(to, grant.endsAt ? Date.parse(grant.endsAt) : to) -
    Math.max(from, Date.parse(grant.startsAt))
  return { length: to - from, overlap: Math.max(0, covered) }
}
