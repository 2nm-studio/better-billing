import React from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { JournalPage } from './composition/journal.js'
import { serverComposition } from './composition/server.js'
import type { Own } from './layout.js'
import { Layout } from './layout.js'
import { AdminPage, ReferencePage, TemplatesPage } from './links.js'
import { AccessPage, CompositionPage, DataPage, EventsPage, PaymentsPage } from './pages.js'
import './styles.css'

const own = (app: string, billing: { readonly $registry: Own['registry'] }): Own => ({
  app,
  registry: billing.$registry,
})

// Une route par famille d'essais, au fil des capacités livrées.
const router = createBrowserRouter([
  {
    // Hors du gabarit : la page de paiement seule.
    lazy: async () => ({ Component: (await import('./invoicing/checkout-page.js')).PayerPage }),
    path: '/paiement/:token',
  },
  {
    children: [
      { Component: CompositionPage, index: true },
      { Component: DataPage, path: 'donnees' },
      { Component: AccessPage, path: 'acces' },
      { Component: PaymentsPage, path: 'paiements' },
      { Component: EventsPage, path: 'evenements' },
      { Component: JournalPage, path: 'journal' },
      { Component: TemplatesPage, path: 'apercu-gabarits' },
      { Component: AdminPage, path: 'portail-admin' },
      { Component: ReferencePage, path: 'reference-api' },
      {
        // Branchée au serveur : la composition vient de lui.
        lazy: async () => {
          const [{ InvoicingPage }, registry] = await Promise.all([
            import('./invoicing/page.js'),
            serverComposition(),
          ])
          return { Component: InvoicingPage, handle: { app: 'Factures (serveur)', registry } }
        },
        path: 'factures',
      },
      {
        lazy: async () => {
          const [{ CheckoutDemoPage }, { billing }] = await Promise.all([
            import('./invoicing/checkout-page.js'),
            import('./invoicing/billing.js'),
          ])
          return { Component: CheckoutDemoPage, handle: own('Portail de paiement', billing) }
        },
        path: 'paiement',
      },
      {
        lazy: async () => {
          const [{ NotificationsPage }, { billing }] = await Promise.all([
            import('./notifications/page.js'),
            import('./notifications/billing.js'),
          ])
          return { Component: NotificationsPage, handle: own('Notifications', billing) }
        },
        path: 'notifications',
      },
      {
        lazy: async () => {
          const [{ SubscriptionsPage }, { billing }] = await Promise.all([
            import('./subscriptions/page.js'),
            import('./subscriptions/billing.js'),
          ])
          return { Component: SubscriptionsPage, handle: own('Abonnements', billing) }
        },
        path: 'abonnements',
      },
    ],
    Component: Layout,
    path: '/',
  },
])

const root = document.querySelector('#root')
if (!root) {
  throw new Error('#root is missing from index.html')
}

createRoot(root).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
)
