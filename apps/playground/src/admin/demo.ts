// Tout visiteur y est l'équipe. Une vraie application reconnaît la personne.
import { billing } from '../server/billing.js'
import { readJson, writeJson } from '../server/store.js'
import { simulate } from './simulate.js'

billing.$authorize(({ caller }) => caller.id === 'sam')

/** Les données de départ : jouées une fois, puis gardées. */
const seed = async (): Promise<void> => {
  if (readJson<boolean>('seeded.json', false)) {
    return
  }
  const first = await simulate(billing)
  console.info('Simulation', first.done, first.failed)
  writeJson('seeded.json', true)
}
await seed()

/** Ajoute de l'activité à la démonstration en cours : `?days=30&seed=3`. */
export const more = async (request: Request): Promise<Response> => {
  const { searchParams } = new URL(request.url)
  const report = await simulate(billing, {
    days: Math.min(Number(searchParams.get('days')) || 30, 365),
    seed: Number(searchParams.get('seed')) || 1,
  })
  return Response.json(report)
}

export const answer = async (request: Request): Promise<Response> =>
  await billing.$handler(request, { caller: { id: 'sam', type: 'user' } })
