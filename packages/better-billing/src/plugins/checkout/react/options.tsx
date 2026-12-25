/** Un bouton par moyen et par prestataire ; le choisi déplie ce qu'il demande. */
import { useState } from 'react'
import { categoryIcons } from '../../payments/contract/index.js'
import type { SessionView } from '../contract/index.js'
import type { Chosen } from './client.js'
import { money, scaleOf } from './format.js'

type Option = SessionView['options'][number]

const FAMILIES = {
  bank: 'Virement',
  card: 'Carte',
  cash: 'Espèces',
  mobile_money: 'Argent mobile',
} as const

const Icon = ({ path }: { readonly path: string }) => (
  <svg aria-hidden="true" className="bb-icon" viewBox="0 0 24 24">
    <path d={path} />
  </svg>
)

const CHEVRON = 'm9 6 6 6-6 6'

interface Paying {
  readonly onPay: (chosen: Chosen) => void
  readonly pending: boolean
  readonly view: SessionView
}

const PayForm = ({ onPay, option, pending, view }: Paying & { readonly option: Option }) => {
  const free = view.partial?.mode === 'free'
  const scale = scaleOf(view.currency)
  // Le champ parle en FCFA ou en euros ; la bibliothèque, en unités mineures.
  const [typed, setTyped] = useState(String(view.dueMinor / scale))
  const amount = free ? Math.round(Number(typed) * scale) : view.nextMinor
  const submit = (data: FormData) => {
    onPay({
      amountMinor: amount,
      fields: Object.fromEntries(
        option.fields.map(({ name }) => [name, String(data.get(name) ?? '')]),
      ),
      method: option.method,
      provider: option.provider,
    })
  }
  return (
    <form action={submit}>
      {option.instructions ? <pre>{option.instructions.value}</pre> : null}
      {free ? (
        <label>
          Montant à payer, au moins {money(view.nextMinor, view.currency)}
          <input
            max={view.dueMinor / scale}
            min={view.nextMinor / scale}
            onChange={(event) => setTyped(event.target.value)}
            required
            step={1 / scale}
            type="number"
            value={typed}
          />
        </label>
      ) : null}
      {option.fields.map(({ label, name }) => (
        <label key={name}>
          {label}
          <input name={name} required />
        </label>
      ))}
      <button className="bb-submit" disabled={pending} type="submit">
        {pending ? 'Envoi…' : `Payer ${money(amount, view.currency)}`}
      </button>
    </form>
  )
}

export const Options = (props: Paying) => {
  const [open, setOpen] = useState<string>()
  const { options } = props.view
  if (options.length === 0) {
    return <p className="bb-error">Aucun moyen de paiement n'accepte ce montant.</p>
  }
  // Un titre de famille ne sert qu'à départager : seul, il répète le bouton.
  const grouped = new Set(options.map(({ family }) => family)).size > 1
  return (
    <>
      {Object.entries(FAMILIES).map(([family, title]) => {
        const offered = options.filter((option) => option.family === family)
        return offered.length === 0 ? null : (
          <section key={family}>
            {grouped ? <h2>{title}</h2> : null}
            {offered.map((option) => {
              const key = `${option.provider}/${option.method}`
              return (
                <div className="bb-method" data-open={open === key} key={key}>
                  <button
                    aria-expanded={open === key}
                    className="bb-option"
                    onClick={() => setOpen(open === key ? undefined : key)}
                    type="button"
                  >
                    <span className="bb-mark">
                      {option.logo ? (
                        <img alt="" height="44" src={option.logo} width="44" />
                      ) : (
                        <Icon path={categoryIcons[option.family]} />
                      )}
                    </span>
                    <span className="bb-name">
                      {option.label}
                      {option.via ? <span className="bb-muted">{option.via}</span> : null}
                    </span>
                    <Icon path={CHEVRON} />
                  </button>
                  {open === key ? <PayForm {...props} option={option} /> : null}
                </div>
              )
            })}
          </section>
        )
      })}
    </>
  )
}
