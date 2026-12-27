import { useEffect, useState, useTransition } from 'react'
import {
  Link,
  NavLink,
  Outlet,
  ScrollRestoration,
  useLocation,
  useMatches,
  useOutletContext,
} from 'react-router'
import type { Billing } from './composition/compose.js'
import { compose } from './composition/compose.js'
import type { Composed } from './composition/registry-panel.js'
import { RegistryPanel } from './composition/registry-panel.js'

/** En haut : le cœur puis les familles de plugins. Dessous : les pages de la famille. */
const FAMILIES = [
  {
    label: 'Cœur',
    packages: 'core, api-reference',
    pages: [
      { label: 'Composition', to: '/' },
      { label: 'Données', to: '/donnees' },
      { label: 'Accès et HTTP', to: '/acces' },
      { label: 'Événements et tâches', to: '/evenements' },
      { label: 'Référence API', to: '/reference-api' },
    ],
  },
  {
    label: 'Facturation',
    packages: 'invoicing, invoicing-templates',
    pages: [
      { label: 'Devis et factures', to: '/factures' },
      { label: 'Gabarits', to: '/apercu-gabarits' },
    ],
  },
  {
    label: 'Paiements',
    packages: 'payments, notchpay, checkout-portal',
    pages: [
      { label: 'Prestataires et moyens', to: '/paiements' },
      { label: 'Portail de paiement', to: '/paiement' },
    ],
  },
  {
    label: 'Abonnements',
    packages: 'catalog, subscriptions, entitlements',
    pages: [{ label: 'Offres et droits', to: '/abonnements' }],
  },
  {
    label: 'Clients et messages',
    packages: 'directory, notifications',
    pages: [
      { label: 'Annuaire', to: '/annuaire' },
      { label: 'Notifications', to: '/notifications' },
    ],
  },
  {
    label: 'Exploitation',
    packages: 'admin-portal, auditor',
    pages: [
      { label: 'Portail d’administration', to: '/portail-admin' },
      { label: 'Journal', to: '/journal' },
    ],
  },
]

const Menu = () => {
  const { pathname } = useLocation()
  const current = FAMILIES.find(({ pages }) => pages.some(({ to }) => to === pathname))
  return (
    <>
      <nav aria-label="Familles">
        {FAMILIES.map((family) => (
          <Link
            aria-current={family === current ? 'true' : undefined}
            key={family.label}
            to={family.pages[0]?.to ?? '/'}
          >
            {family.label}
          </Link>
        ))}
      </nav>
      {current ? (
        <div className="subbar">
          <nav aria-label={`Pages : ${current.label}`}>
            {current.pages.map(({ label, to }) => (
              <NavLink end key={to} to={to}>
                {label}
              </NavLink>
            ))}
          </nav>
          <code>{current.packages}</code>
        </div>
      ) : null}
    </>
  )
}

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
        <Menu />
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
