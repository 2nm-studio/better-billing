// Le **vrai** prestataire Notch Pay, avec un réseau simulé : aucun appel ne sort.
import { notchPayProvider } from '@2nm-studio/better-billing-notchpay'

/** Ce que « Notch Pay » répondra à la prochaine vérification. */
const phone = new Map([['status', 'processing']])

export const confirmOnPhone = () => {
  phone.set('status', 'complete')
}

const options = {
  fetch: (_url: string, { method }: RequestInit) =>
    Promise.resolve(
      Response.json({
        transaction:
          method === 'GET'
            ? { status: phone.get('status') }
            : { reference: `demo-${crypto.randomUUID()}` },
      }),
    ),
  publicKey: 'pk_test_demo',
}

export const notchPayDemo = notchPayProvider(options)

/** Un second compte, à pastille : pour voir comment la page les distingue. */
export const notchPaySandbox = notchPayProvider({
  ...options,
  badge: 'Démo',
  id: 'notchpayDemo',
})
