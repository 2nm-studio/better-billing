/** La date d'une étape : des jours depuis une référence, à une heure d'un fuseau. */

const DAY_MS = 86_400_000

/** Ce qu'il faut ajouter à l'instant universel pour lire l'heure du fuseau. */
const offsetOf = (timeZone: string, instant: number): number => {
  const parts = new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    hour: 'numeric',
    hourCycle: 'h23',
    minute: 'numeric',
    month: 'numeric',
    timeZone,
    year: 'numeric',
  }).formatToParts(instant)
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value)
  const wall = Date.UTC(read('year'), read('month') - 1, read('day'), read('hour'), read('minute'))
  return wall - Math.floor(instant / 60_000) * 60_000
}

export const dueAt = (
  { anchorOn, now, offsetDays }: { anchorOn: string | undefined; now: Date; offsetDays: number },
  at: { readonly time: string; readonly timeZone: string },
): Date => {
  if (!anchorOn) {
    return new Date(now.getTime() + offsetDays * DAY_MS)
  }
  const wall = Date.parse(`${anchorOn}T${at.time}:00Z`) + offsetDays * DAY_MS
  // Deux passes : la première devine le décalage, la seconde le corrige au changement d'heure.
  const guess = wall - offsetOf(at.timeZone, wall)
  return new Date(wall - offsetOf(at.timeZone, guess))
}
