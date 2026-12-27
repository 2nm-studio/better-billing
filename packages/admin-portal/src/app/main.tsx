/** Le navigateur reprend la page rendue par le serveur et lui redemande les données. */
import { hydrateRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { Dashboard } from '../charts/dashboard.js'
import { DATA_HEADER } from '../data.js'
import '../charts/charts.css'
import { routesWith } from './routes.js'
import { DashboardContext } from './views.js'

const root = document.querySelector<HTMLElement>('#root')
const address = root?.dataset.address

const ask = async (url: string, route: string, init?: RequestInit): Promise<unknown> => {
  const response = await fetch(url, { ...init, headers: { [DATA_HEADER]: route } })
  if (!response.ok) {
    throw new Response(null, { status: response.status })
  }
  return await response.json()
}

if (root && address) {
  const router = createBrowserRouter(
    routesWith({
      action: async ({ request }) =>
        await ask(request.url, 'payments', {
          body: new URLSearchParams(
            [...(await request.formData())].map(([name, value]) => [name, String(value)]),
          ),
          method: 'POST',
        }),
      loader:
        (id) =>
        async ({ request }) =>
          await ask(request.url, id),
    }),
    { basename: address },
  )
  // Les graphiques arrivent après la reprise : la page du serveur reste identique.
  hydrateRoot(
    root,
    <DashboardContext value={Dashboard}>
      <RouterProvider router={router} />
    </DashboardContext>,
  )
}
