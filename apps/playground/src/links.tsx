import type { PDFViewer } from '@embedpdf/react-pdf-viewer'
import { useEffect, useRef, useState } from 'react'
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

const DOCUMENTS = [
  ['invoice', 'Facture'],
  ['quote', 'Devis'],
] as const

interface Shown {
  readonly src: string
  readonly title: string
}

/** Le document dans la page : la modale native gère le focus et la touche Échap. */
const Reader = ({ onClose, src, title }: Shown & { readonly onClose: () => void }) => {
  const dialog = useRef<HTMLDialogElement>(null)
  // Chargé à l'ouverture seulement : le lecteur et son moteur sont lourds.
  const [Viewer, setViewer] = useState<typeof PDFViewer>()
  useEffect(() => {
    dialog.current?.showModal()
    const load = async () => {
      const viewer = await import('@embedpdf/react-pdf-viewer')
      setViewer(() => viewer.PDFViewer)
    }
    load()
  }, [])
  return (
    <dialog aria-label={title} className="reader" onClose={onClose} ref={dialog}>
      <header>
        <strong className="capitalize">{title}</strong>
        <button onClick={() => dialog.current?.close()} type="button">
          Fermer
        </button>
      </header>
      <div className="reader-body">
        {Viewer ? (
          <Viewer
            config={{
              disabledCategories: ['annotation', 'redaction'],
              i18n: { defaultLocale: 'fr', fallbackLocale: 'en' },
              // Le moteur lit le fichier depuis un worker : il lui faut l'adresse complète.
              src: new URL(src, location.href).href,
              theme: { preference: 'system' },
            }}
            style={{ height: '100%' }}
          />
        ) : (
          <p className="muted">Chargement du lecteur…</p>
        )}
      </div>
    </dialog>
  )
}

export const TemplatesPage = () => {
  const [shown, setShown] = useState<Shown>()
  return (
    <>
      <h1>Gabarits des documents</h1>
      <p>Quatre thèmes, chacun sur une facture et un devis d’exemple.</p>
      <p className="actions">
        <Open href="/gabarits" label="Comparer les quatre" />
      </p>
      <div className="themes">
        {THEMES.map(([theme, engine]) => (
          <section key={theme}>
            <h2 className="capitalize">{theme}</h2>
            <p className="muted">{engine}</p>
            <p className="actions">
              {DOCUMENTS.map(([kind, label]) => (
                <button
                  key={kind}
                  onClick={() =>
                    setShown({
                      src: `/gabarits/${theme}-${kind}.pdf`,
                      title: `${label} · ${theme}`,
                    })
                  }
                  type="button"
                >
                  {label}
                </button>
              ))}
            </p>
          </section>
        ))}
      </div>
      {shown ? <Reader {...shown} onClose={() => setShown(undefined)} /> : null}
    </>
  )
}
