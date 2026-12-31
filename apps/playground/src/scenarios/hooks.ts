import { BillingClientError } from '@2nm-studio/better-billing/client'
import { useState, useTransition } from 'react'
import type { Done } from '../factures/client.js'
import { Refused } from '../factures/client.js'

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
