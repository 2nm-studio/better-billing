// Le **vrai** prestataire Notch Pay, avec un réseau simulé : aucun appel ne sort.
import { notchPayProvider } from '@2nm-studio/better-billing/payments/notchpay'

/** Ce que « Notch Pay » répondra à la prochaine vérification. */
const phone = new Map([['status', 'processing']])

export const confirmOnPhone = () => {
  phone.set('status', 'complete')
}

export const notchPayDemo = notchPayProvider({
  fetch: (_url, { method }) =>
    Promise.resolve(
      Response.json({
        transaction:
          method === 'GET'
            ? { status: phone.get('status') }
            : { reference: `demo-${crypto.randomUUID()}` },
      }),
    ),
  publicKey: 'pk_test_demo',
})
