// Un engagement d'un an, payé chaque mois.
import { useEffect, useState } from 'react'
import { act, read } from '../factures/client.js'
import { CHANGED, useRun, useStored } from '../scenarios/hooks.js'
import { Said, Step } from '../scenarios/scenario.js'

interface State {
  readonly commitment: { of: number; paid: number; remainingMinor: number } | null
  readonly due: number | null
  readonly paidUntil: string | null
  readonly scheduled: boolean
}

export const Commitment = () => {
  const calls = useRun()
  const [customer, setCustomer] = useStored('commitment.customer')
  const [state, setState] = useState<State | null>(null)
  useEffect(() => {
    const load = async () =>
      setState(customer ? await read<State | null>(`/app/commitment?customer=${customer}`) : null)
    load()
    addEventListener(CHANGED, load)
    return () => removeEventListener(CHANGED, load)
  }, [customer])
  const press = (name: string) => () =>
    calls.run(async () => {
      const answer = await act(name, { customer })
      if (answer.customer) {
        setCustomer(answer.customer)
      }
      return answer
    })
  return (
    <ol className="steps">
      <Step what="Une société prend un an, avec remise, et paie chaque mois.">
        <button disabled={calls.pending} onClick={press('subscribeYear')} type="button">
          Souscrire un an en 12 fois
        </button>
      </Step>
      <Step what="Chaque échéance est demandée, puis payée.">
        {state?.commitment ? (
          <p>
            {state.commitment.paid} échéance(s) payée(s) sur {state.commitment.of} · reste{' '}
            {state.commitment.remainingMinor.toLocaleString('fr')} XAF
            {state.paidUntil
              ? ` · accès jusqu’au ${new Date(state.paidUntil).toLocaleDateString('fr')}`
              : ''}
          </p>
        ) : null}
        <button
          disabled={calls.pending || !customer}
          onClick={press('payInstallment')}
          type="button"
        >
          Payer l’échéance suivante
        </button>
      </Step>
      <Step what="Elle veut moins cher : refusé aussitôt, programmé pour l’année d’après.">
        <button disabled={calls.pending || !customer} onClick={press('cheaperLater')} type="button">
          Passer à Studio Léger ensuite
        </button>
        {state?.scheduled ? <p>Studio Léger est programmé.</p> : null}
        <Said said={calls.said} />
      </Step>
    </ol>
  )
}
