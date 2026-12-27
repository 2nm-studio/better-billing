// Une mise en situation : qui fait quoi, les gestes à faire, ce qu'on voit, et le code derrière.
import { BillingClientError } from '@2nm-studio/better-billing/client'
import type { ReactNode } from 'react'
import { useState, useTransition } from 'react'
import type { Done } from '../factures/client.js'
import { Refused } from '../factures/client.js'
import { usePortalAddress } from './portal-address.js'

/** Dit aux cartes de se relire après un geste. */
export const CHANGED = 'billing:changed'

/** Gardé dans le navigateur : un rechargement ne fait pas perdre le fil du scénario. */
export const useStored = (name: string): [string, (value: string) => void] => {
  const [value, setValue] = useState(() => localStorage.getItem(name) ?? '')
  return [
    value,
    (next) => {
      localStorage.setItem(name, next)
      setValue(next)
    },
  ]
}

/** Les gestes d'un scénario : un à la fois, avec la réponse ou le refus. */
export const useRun = () => {
  const [said, setSaid] = useState<{ failed: boolean; text: string }>()
  const [pending, start] = useTransition()
  const run = (call: () => Promise<Done | string>) => {
    start(async () => {
      try {
        const done = await call()
        setSaid({ failed: false, text: typeof done === 'string' ? done : done.message })
      } catch (error) {
        if (!(error instanceof Refused || error instanceof BillingClientError)) {
          throw error
        }
        setSaid({ failed: true, text: error.message })
      }
      dispatchEvent(new Event(CHANGED))
    })
  }
  return { pending, run, said }
}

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
