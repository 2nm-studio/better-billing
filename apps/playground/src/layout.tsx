import type { Registry } from '@2nm-studio/better-billing'
import { useState } from 'react'
import { NavLink, Outlet, ScrollRestoration, useMatches, useOutletContext } from 'react-router'
import type { Billing } from './composition/compose.js'
import { compose } from './composition/compose.js'
import { RegistryPanel } from './composition/registry-panel.js'

/** Une page par famille d'essais ; toutes partagent la même application et la même base. */
const PAGES = [
  { label: 'Composition', to: '/' },
  { label: 'Données', to: '/donnees' },
  { label: 'Accès et HTTP', to: '/acces' },
  { label: 'Paiements', to: '/paiements' },
  { label: 'Événements', to: '/evenements' },
  { label: 'Factures', to: '/factures' },
  { label: 'Portail de paiement', to: '/paiement' },
  { label: 'Notifications', to: '/notifications' },
  { label: 'Abonnements', to: '/abonnements' },
  { label: 'Journal', to: '/journal' },
] as const

/** Ce qu'une page à part dit de son application ; les autres partagent la même. */
export interface Own {
  readonly app: string
  readonly registry: Registry
}

export const useBilling = () => useOutletContext<Billing>()

export const Layout = () => {
  const [billing] = useState(compose)
  const own = useMatches().at(-1)?.handle as Own | undefined

  return (
    <>
      <header className="bar">
        <strong>Better Billing</strong>
        <span className="muted">playground · données fictives</span>
        <nav aria-label="Essais">
          {PAGES.map(({ label, to }) => (
            <NavLink end key={to} to={to}>
              {label}
            </NavLink>
          ))}
          <a href="/api/billing/admin">Portail d’administration</a>
          <a href="/api/billing/reference">Référence API</a>
        </nav>
      </header>
      <main className="layout">
        <aside aria-label="Composition">
          <h2>Ce qui est composé</h2>
          <p>
            {own ? `L'application de la page ${own.app}.` : "L'application partagée des essais."}
          </p>
          <RegistryPanel key={own?.app} registry={own?.registry ?? billing.$registry} />
        </aside>
        <div>
          <Outlet context={billing} />
        </div>
      </main>
      <ScrollRestoration />
    </>
  )
}
