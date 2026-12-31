// Le **vrai** prestataire Notch Pay, avec un réseau simulé : aucun appel ne sort.
import { notchPayProvider } from '@2nm-studio/better-billing-notchpay'

/** Les références qu'Awa a validées ; les autres restent en attente, comme chez Notch Pay. */
const validated = new Set<string>()
let latest = ''

/** Awa valide sur son téléphone : seul le dernier paiement demandé. */
export const confirmOnPhone = () => {
  validated.add(latest)
}

const options = {
  fetch: (url: string, { method }: RequestInit) => {
    if (method === 'POST') {
      latest = `demo-${crypto.randomUUID()}`
      return Promise.resolve(Response.json({ transaction: { reference: latest } }))
    }
    if (method !== 'GET') {
      return Promise.resolve(Response.json({}))
    }
    const status = validated.has(url.slice(url.lastIndexOf('/') + 1)) ? 'complete' : 'processing'
    return Promise.resolve(Response.json({ transaction: { status } }))
  },
  publicKey: 'pk_test_demo',
}

export const notchPayDemo = notchPayProvider(options)

/** Un second compte, à pastille : pour voir comment la page les distingue. */
export const notchPaySandbox = notchPayProvider({
  ...options,
  badge: 'Démo',
  id: 'notchpayDemo',
})
