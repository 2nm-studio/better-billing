import type { ReactNode } from 'react'
import type { useRun } from './hooks.js'
import { usePortalAddress } from './portal-address.js'

export type Run = ReturnType<typeof useRun>

export const Said = ({ said }: Pick<Run, 'said'>) =>
  said ? (
    <output className={said.failed ? 'result result-error' : 'result'}>{said.text}</output>
  ) : null

/** Un nouvel onglet, toujours : le playground reste là où vous êtes. */
export const Outside = ({ children, href }: { children: ReactNode; href: string }) => (
  <a href={href} rel="noreferrer" target="_blank">
    {children} ↗
  </a>
)

export const Scenario = ({
  admin,
  children,
  code,
  story,
  title,
}: {
  /** La rubrique du portail d'administration où retrouver le résultat. */
  admin?: string
  children: ReactNode
  code: string
  story: string
  title: string
}) => {
  const portal = usePortalAddress()
  return (
    <section className="scenario">
      <h2>{title}</h2>
      <p>{story}</p>
      {children}
      <details>
        <summary>Le code derrière</summary>
        <pre>
          <code>{code}</code>
        </pre>
      </details>
      {admin && portal ? (
        <p className="muted">
          <Outside href={`${portal}#${admin}`}>Retrouver dans l’administration</Outside>
        </p>
      ) : null}
    </section>
  )
}

/** Un geste, numéroté par la liste qui le porte. */
export const Step = ({ children, what }: { children: ReactNode; what: string }) => (
  <li>
    <p>{what}</p>
    {children}
  </li>
)
