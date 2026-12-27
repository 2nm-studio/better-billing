import { useEffect, useState, useTransition } from 'react'
import { NavLink, Outlet, ScrollRestoration, useMatches, useOutletContext } from 'react-router'
import type { Billing } from './composition/compose.js'
import { compose } from './composition/compose.js'
import type { Composed } from './composition/registry-panel.js'
import { RegistryPanel } from './composition/registry-panel.js'

/** Une page par famille d'essais ; toutes partagent la même application et la même base. */
const PAGES = [
  { label: 'Composition', to: '/' },
  { label: 'Annuaire', to: '/annuaire' },
  { label: 'Données', to: '/donnees' },
  { label: 'Accès et HTTP', to: '/acces' },
  { label: 'Paiements', to: '/paiements' },
  { label: 'Événements', to: '/evenements' },
  { label: 'Factures', to: '/factures' },
  { label: 'Portail de paiement', to: '/paiement' },
  { label: 'Notifications', to: '/notifications' },
  { label: 'Abonnements', to: '/abonnements' },
  { label: 'Journal', to: '/journal' },
  { label: 'Gabarits', to: '/apercu-gabarits' },
  { label: 'Portail d’administration', to: '/portail-admin' },
  { label: 'Référence API', to: '/reference-api' },
] as const

/** Ce qu'une page à part dit de son application ; les autres partagent la même. */
export interface Own {
  readonly app: string
  readonly registry: Composed
}

export const useBilling = () => useOutletContext<Billing>()

/** La date de l'application, et le retour aux données de départ. */
const Tools = () => {
  const [today, setToday] = useState('')
  const [pending, start] = useTransition()
  useEffect(() => {
    const load = async () => {
      const response = await fetch('/app/state')
      const { now } = await response.json()
      setToday(new Date(now).toLocaleDateString('fr', { dateStyle: 'long' }))
    }
    load()
    addEventListener('click', load)
    return () => removeEventListener('click', load)
  }, [])
  return (
    <div className="tools">
      <small className="brand-note">{today ? `Date de l’application : ${today}` : ''}</small>
      <button
        disabled={pending}
        onClick={() =>
          start(async () => {
            await fetch('/app/reset', { method: 'POST' })
            // Les scénarios en cours pointaient sur des données disparues.
            localStorage.clear()
            location.reload()
          })
        }
        type="button"
      >
        {pending ? 'Réinitialisation…' : 'Réinitialiser'}
      </button>
    </div>
  )
}

export const Layout = () => {
  const [billing] = useState(compose)
  const own = useMatches().at(-1)?.handle as Own | undefined

  return (
    <>
      <header className="bar">
        <div className="brand">
          <strong>Better Billing</strong>
          <span className="brand-tag">playground</span>
          <Tools />
        </div>
        <nav aria-label="Essais">
          {PAGES.map(({ label, to }) => (
            <NavLink end key={to} to={to}>
              {label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="layout">
        <aside aria-label="Composition">
          <h2>Ce qui est composé</h2>
          <p>
            {own ? `L'application de la page ${own.app}.` : "L'application partagée des essais."}
          </p>
          <div className="composed">
            <RegistryPanel key={own?.app} registry={own?.registry ?? billing.$registry} />
          </div>
        </aside>
        <div>
          <Outlet context={billing} />
        </div>
      </main>
      <ScrollRestoration />
    </>
  )
}
