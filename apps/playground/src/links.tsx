import { usePortalAddress } from './scenarios/portal-address.js'

// Ce que le serveur sert à part : chaque page y mène, dans un nouvel onglet.
const Open = ({ href, label }: { href: string; label: string }) => (
  <a className="action" href={href} rel="noreferrer" target="_blank">
    {label}
    <span aria-hidden="true"> ↗</span>
    <span className="sr-only"> (nouvel onglet)</span>
  </a>
)

export const AdminPage = () => {
  const portal = usePortalAddress()
  return (
    <>
      <h1>Portail d’administration</h1>
      <p>
        Le portail livré par <code>admin-portal</code>, sur des données de démonstration : clients,
        factures, sessions Checkout, abonnements.
      </p>
      <p className="actions">{portal ? <Open href={portal} label="Ouvrir le portail" /> : null}</p>
    </>
  )
}

export const ReferencePage = () => (
  <>
    <h1>Référence API</h1>
    <p>Les routes et les événements d’une application qui compose les plugins.</p>
    <p className="actions">
      <Open href="/api/billing/reference" label="Lire la référence" />
      <Open href="/api/billing/openapi/document" label="Document OpenAPI" />
      <Open href="/api/billing/asyncapi/document" label="Document AsyncAPI" />
    </p>
  </>
)

const THEMES = [
  ['aurora', 'React PDF'],
  ['orion', 'React PDF'],
  ['citrine', 'Typst'],
  ['onyx', 'Typst'],
] as const

export const TemplatesPage = () => (
  <>
    <h1>Gabarits des documents</h1>
    <p>Quatre thèmes, chacun sur une facture et un devis d’exemple.</p>
    <p className="actions">
      <Open href="/gabarits" label="Comparer les quatre" />
    </p>
    {THEMES.map(([theme, engine]) => (
      <section key={theme}>
        <h2 className="capitalize">{theme}</h2>
        <p className="muted">{engine}</p>
        <p className="actions">
          <Open href={`/gabarits/${theme}-invoice.pdf`} label="Facture" />
          <Open href={`/gabarits/${theme}-quote.pdf`} label="Devis" />
        </p>
      </section>
    ))}
  </>
)
