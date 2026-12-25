import { useState } from 'react'
import { NavLink, Outlet, ScrollRestoration, useLocation, useOutletContext } from 'react-router'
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

/** Ces pages ont leur propre application et leur base : la colonne ne les décrit pas. */
const ALONE: readonly string[] = ['/factures', '/paiement', '/notifications', '/abonnements']

export const useBilling = () => useOutletContext<Billing>()

export const Layout = () => {
  const [{ composition, removed, run }, setState] = useState(() => {
    const nothing = { drizzle: false, notes: false }
    return { composition: compose(nothing), removed: nothing, run: 0 }
  })

  const alone = ALONE.includes(useLocation().pathname)

  const recompose = (next: typeof removed) => {
    setState({ composition: compose(next), removed: next, run: run + 1 })
  }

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
          <a href="/api/billing/reference">Référence API</a>
        </nav>
      </header>
      <main className={alone ? 'layout layout-alone' : 'layout'}>
        <aside aria-label="Composition" hidden={alone}>
          <h2>Ce qui est composé</h2>
          <label className="switch">
            <input
              checked={removed.notes}
              onChange={(event) => recompose({ ...removed, notes: event.target.checked })}
              type="checkbox"
            />
            Retirer le plugin notes
          </label>
          <label className="switch">
            <input
              checked={removed.drizzle}
              onChange={(event) => recompose({ ...removed, drizzle: event.target.checked })}
              type="checkbox"
            />
            Retirer le code Drizzle de debts
          </label>
          <output className={composition.billing ? 'result' : 'result result-error'}>
            {composition.refusal ?? "Démarrage réussi : l'application est composée."}
          </output>
          {composition.billing ? <RegistryPanel registry={composition.billing.$registry} /> : null}
        </aside>
        <div>
          {composition.billing ? (
            <div key={run}>
              <Outlet context={composition.billing} />
            </div>
          ) : (
            <p>
              L'application ne démarre pas : le refus est affiché sous « Ce qui est composé ».
              Décochez la case pour continuer.
            </p>
          )}
        </div>
      </main>
      <ScrollRestoration />
    </>
  )
}
