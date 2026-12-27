// Tout visiteur y est l'équipe. Une vraie application reconnaît la personne.
import { billing } from './billing.js'
import { seed } from './seed.js'

billing.$authorize(({ caller }) => caller.id === 'sam')
await seed(billing)

export const answer = async (request: Request): Promise<Response> =>
  await billing.$handler(request, { caller: { id: 'sam', type: 'user' } })
