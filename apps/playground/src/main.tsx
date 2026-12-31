import React from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { serverComposition } from './composition/server.js'
import { Layout } from './layout.js'
import { AdminPage, ReferencePage, TemplatesPage } from './links.js'
import { AccessPage, CompositionPage, DataPage } from './pages.js'
import './styles.css'

// Une route par famille d'essais, au fil des capacités livrées.
const router = createBrowserRouter([
  {
    children: [
      { Component: CompositionPage, index: true },
      { Component: DataPage, path: 'donnees' },
      { Component: AccessPage, path: 'acces' },
      {
        lazy: async () => {
          const [{ PaymentsPage }, registry] = await Promise.all([
            import('./scenarios/payments-page.js'),
            serverComposition(),
          ])
          return { Component: PaymentsPage, handle: { app: 'Paiements', registry } }
        },
        path: 'paiements',
      },
      {
        lazy: async () => {
          const [{ EventsPage }, registry] = await Promise.all([
            import('./scenarios/events-page.js'),
            serverComposition(),
          ])
          return { Component: EventsPage, handle: { app: 'Événements', registry } }
        },
        path: 'evenements',
      },
      {
        lazy: async () => {
          const [{ JournalPage }, registry] = await Promise.all([
            import('./scenarios/journal-page.js'),
            serverComposition(),
          ])
          return { Component: JournalPage, handle: { app: 'Journal', registry } }
        },
        path: 'journal',
      },
      { Component: TemplatesPage, path: 'apercu-gabarits' },
      { Component: AdminPage, path: 'portail-admin' },
      { Component: ReferencePage, path: 'reference-api' },
      {
        lazy: async () => {
          const [{ DirectoryPage }, registry] = await Promise.all([
            import('./scenarios/directory-page.js'),
            serverComposition(),
          ])
          return { Component: DirectoryPage, handle: { app: 'Annuaire', registry } }
        },
        path: 'annuaire',
      },
      {
        // Branchée au serveur : la composition vient de lui.
        lazy: async () => {
          const [{ InvoicingPage }, registry] = await Promise.all([
            import('./invoicing/page.js'),
            serverComposition(),
          ])
          return { Component: InvoicingPage, handle: { app: 'Factures', registry } }
        },
        path: 'factures',
      },
      {
        lazy: async () => {
          const [{ PortalPage }, registry] = await Promise.all([
            import('./invoicing/portal-page.js'),
            serverComposition(),
          ])
          return { Component: PortalPage, handle: { app: 'Portail de paiement', registry } }
        },
        path: 'paiement',
      },
      {
        lazy: async () => {
          const [{ NotificationsPage }, registry] = await Promise.all([
            import('./notifications/page.js'),
            serverComposition(),
          ])
          return { Component: NotificationsPage, handle: { app: 'Notifications', registry } }
        },
        path: 'notifications',
      },
      {
        lazy: async () => {
          const [{ SubscriptionsPage }, registry] = await Promise.all([
            import('./subscriptions/page.js'),
            serverComposition(),
          ])
          return { Component: SubscriptionsPage, handle: { app: 'Abonnements', registry } }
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
