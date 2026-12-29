/** L'application de la page de paiement : une route, le jeton de l'adresse. */
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, useLoaderData } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import type { CheckoutClient } from './client.js'
import { checkoutHttpClient, resolveSession } from './client.js'
import { money } from './format.js'
import { CheckoutPage } from './page.js'
import { Notice } from './status.js'

// L'adresse est `{plugin}/{jeton}` : ce qui précède le jeton est celle des fonctions.
const path = window.location.pathname.replace(/\/+$/u, '')
const checkoutPath = path.slice(0, path.lastIndexOf('/'))

/** L'onglet dit de quoi il s'agit : la facture, la somme, le marchand. */
const titled = (client: CheckoutClient): CheckoutClient => ({
  ...client,
  get: async () => {
    const view = await client.get()
    const { brand, currency, dueMinor, invoice, payableMinor, state } = view
    const amount = state === 'paid' ? 'Réglé' : money(payableMinor || dueMinor, currency)
    document.title = [invoice ? `Facture ${invoice.number}` : 'Paiement', amount, brand?.name]
      .filter(Boolean)
      .join(' · ')
    return view
  },
})

const Payment = () => <CheckoutPage client={useLoaderData<CheckoutClient>()} />

const router = createBrowserRouter(
  [
    {
      Component: Payment,
      ErrorBoundary: () => <Notice>Ce lien de paiement n'est pas valide.</Notice>,
      HydrateFallback: () => <Notice>Chargement…</Notice>,
      loader: async ({ params }) => {
        const token = params.token ?? ''
        const sessionId = await resolveSession({ checkoutPath, token })
        return titled(checkoutHttpClient({ checkoutPath, sessionId, token }))
      },
      path: ':token',
    },
  ],
  { basename: checkoutPath || '/' },
)

const root = document.querySelector('#root')
if (root) {
  createRoot(root).render(<RouterProvider router={router} />)
}
