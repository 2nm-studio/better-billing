/** L'horloge de l'application : la simulation la recule, l'écran peut l'avancer. */
import { readJson, writeJson } from '../server/store.js'

const DAY = 86_400_000

let shift = 0

const ahead = () => readJson('clock.json', 0)

export const clock = (): Date => new Date(Date.now() + shift + ahead())

export const advance = (days: number): void => {
  writeJson('clock.json', ahead() + days * DAY)
}

/** `0` rend l'heure courante, `30` place la suite trente jours plus tôt. */
export const travel = (daysAgo: number): void => {
  shift = -daysAgo * DAY
}

export const dateIn = (days: number): string =>
  new Date(clock().getTime() + days * DAY).toISOString().slice(0, 10)
