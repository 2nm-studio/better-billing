/** L'horloge de la démonstration : la simulation la recule pour étaler ses gestes. */
const DAY = 86_400_000

let shift = 0

export const clock = (): Date => new Date(Date.now() + shift)

/** `0` rend l'heure réelle, `30` place la suite trente jours plus tôt. */
export const travel = (daysAgo: number): void => {
  shift = -daysAgo * DAY
}

export const dateIn = (days: number): string =>
  new Date(clock().getTime() + days * DAY).toISOString().slice(0, 10)
