import { BillingError } from '../../../../core/index.js'

const RANK = /\{sequence(?::(?<width>\d+))?\}/u

export const formatNumber = (format: string, rank: number): string => {
  if (!RANK.test(format)) {
    throw new BillingError('NUMBERING_INVALID', `${format} has no {sequence}`)
  }
  return format.replace(RANK, (_token, width: string | undefined) =>
    String(rank).padStart(Number(width ?? 0), '0'),
  )
}

export interface Day {
  readonly day: string
  readonly month: string
  readonly year: string
}

/** Le jour du calendrier dans un fuseau : une facture de fin d'année dépend de lui. */
export const dayOf = (instant: Date, timeZone: string): Day => {
  const parts = new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    month: '2-digit',
    timeZone,
    year: 'numeric',
  }).formatToParts(instant)
  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? ''
  return { day: read('day'), month: read('month'), year: read('year') }
}
