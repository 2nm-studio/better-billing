import React from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { JournalPage } from './composition/journal.js'
import { Layout } from './layout.js'
import { AccessPage, CompositionPage, DataPage, EventsPage, PaymentsPage } from './pages.js'
import './styles.css'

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
      {
        // Chargée à la demande : la page a sa propre base.
        lazy: async () => ({ Component: (await import('./invoicing/page.js')).InvoicingPage }),
        path: 'factures',
      },
      {
        lazy: async () => ({
          Component: (await import('./invoicing/checkout-page.js')).CheckoutDemoPage,
        }),
        path: 'paiement',
      },
      {
        lazy: async () => ({
          Component: (await import('./notifications/page.js')).NotificationsPage,
        }),
        path: 'notifications',
      },
      {
        lazy: async () => ({
          Component: (await import('./subscriptions/page.js')).SubscriptionsPage,
        }),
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
