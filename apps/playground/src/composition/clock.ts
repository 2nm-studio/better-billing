/** L'horloge de l'application : celle de la machine, qu'on peut avancer. */
let ahead = 0

export const clock = (): Date => new Date(Date.now() + ahead)

export const advanceClock = (milliseconds: number): void => {
  ahead += milliseconds
}
