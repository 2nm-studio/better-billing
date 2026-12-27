/** L'application de la page de paiement : une route, le jeton de l'adresse. */
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, useLoaderData } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import type { CheckoutClient } from './client.js'
import { checkoutHttpClient, resolveSession } from './client.js'
import { CheckoutPage } from './page.js'
import { Notice } from './status.js'

// L'adresse est `{plugin}/{jeton}` : ce qui précède le jeton est celle des fonctions.
const path = window.location.pathname.replace(/\/+$/u, '')
const checkoutPath = path.slice(0, path.lastIndexOf('/'))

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
        return checkoutHttpClient({ checkoutPath, sessionId, token })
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
