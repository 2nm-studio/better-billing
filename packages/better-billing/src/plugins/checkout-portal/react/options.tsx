/** Le payeur choisit un moyen ; dessous, un seul formulaire s'adapte à son choix. */
import { useState } from 'react'
import { categoryIcons } from '../../payments/contract/index.js'
import type { SessionView } from '../contract/index.js'
import type { Chosen } from './client.js'
import { money, scaleOf, symbolOf } from './format.js'
import { Icon, PATHS } from './icons.js'
import { PhoneInput } from './phone-input.js'

type Option = SessionView['options'][number]

const FAMILIES = {
  mobile_money: 'Argent mobile',
  bank: 'Banque',
  card: 'Carte',
  cash: 'Espèces',
} as const

interface Paying {
  readonly onPay: (chosen: Chosen) => void
  readonly pending: boolean
  readonly view: SessionView
}

const keyOf = ({ method, provider }: Option): string => `${provider}/${method}`

/** Le montant que le payeur choisit, entre le minimum et le reste. */
const Typed = ({
  onType,
  typed,
  view,
}: {
  readonly onType: (value: string) => void
  readonly typed: string
  readonly view: SessionView
}) => {
  const scale = scaleOf(view.currency)
  return (
    <label>
      Montant
      <span className="bb-group">
        <input
          inputMode="decimal"
          max={view.payableMinor / scale}
          min={view.nextMinor / scale}
          onChange={(event) => onType(event.target.value)}
          required
          step={1 / scale}
          type="number"
          value={typed}
        />
        <span>{symbolOf(view.currency)}</span>
      </span>
      <small>
        Vous pouvez payer en plusieurs fois, au moins {money(view.nextMinor, view.currency)}.
      </small>
    </label>
  )
}

const PayForm = ({ onPay, option, pending, view }: Paying & { readonly option: Option }) => {
  const scale = scaleOf(view.currency)
  const free = view.partial?.mode === 'free'
  // Le champ parle en FCFA ou en euros ; la bibliothèque, en unités mineures.
  const [typed, setTyped] = useState(String(view.payableMinor / scale))
  const amount = free ? Math.round(Number(typed) * scale) : view.nextMinor
  // Les consignes annoncent tout le reste : elles suivent le montant saisi.
  const instructions = option.instructions?.value.replaceAll(
    money(view.payableMinor, view.currency),
    money(amount, view.currency),
  )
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
    <form action={submit} className="bb-form">
      {instructions ? <p className="bb-instructions">{instructions}</p> : null}
      {free ? (
        <Typed onType={setTyped} typed={typed} view={view} />
      ) : (
        // Pas un champ : rien ici ne se modifie.
        <p className="bb-amount">
          <span>Montant</span>
          <strong>{money(amount, view.currency)}</strong>
        </p>
      )}
      {option.fields.map(({ label, name }) =>
        name === 'phone' ? (
          // Pas un <label> : il y a deux contrôles, chacun nommé.
          <fieldset className="bb-field" key={`${keyOf(option)}/${name}`}>
            <PhoneInput initial={option.country} label={label} name={name} />
          </fieldset>
        ) : (
          <label key={`${keyOf(option)}/${name}`}>
            {label}
            <input name={name} required />
          </label>
        ),
      )}
      <button className="bb-submit" disabled={pending} type="submit">
        <Icon path={PATHS.lock} />
        {pending ? 'Envoi…' : `Payer ${money(amount, view.currency)}`}
      </button>
    </form>
  )
}

const Choice = ({
  checked,
  onChoose,
  option,
}: {
  readonly checked: boolean
  readonly onChoose: () => void
  readonly option: Option
}) => (
  <label className="bb-choice">
    <input checked={checked} name="bb-method" onChange={onChoose} type="radio" />
    <span className="bb-mark">
      {option.logo ? (
        <img alt="" height="40" src={option.logo} width="40" />
      ) : (
        <Icon path={categoryIcons[option.family]} />
      )}
    </span>
    <span className="bb-name">
      {option.label}
      {option.via ? (
        <small>
          {option.viaLogo ? <img alt="" height="12" src={option.viaLogo} width="12" /> : null}
          {option.via}
        </small>
      ) : null}
    </span>
    {option.badge ? <em className="bb-badge">{option.badge}</em> : null}
  </label>
)

export const Options = (props: Paying) => {
  const { options } = props.view
  const [chosen, setChosen] = useState<string>()
  const current =
    options.find((option) => keyOf(option) === chosen) ??
    // Sans choix, le premier affiché : les catégories ont leur ordre.
    Object.keys(FAMILIES)
      .map((family) => options.find((option) => option.family === family))
      .find(Boolean)
  if (!current) {
    return <p className="bb-error">Aucun moyen de paiement n'accepte ce montant.</p>
  }
  return (
    <>
      {Object.entries(FAMILIES).map(([family, title]) => {
        const offered = options.filter((option) => option.family === family)
        return offered.length === 0 ? null : (
          <fieldset key={family}>
            <legend>{title}</legend>
            <div className="bb-choices">
              {offered.map((option) => (
                <Choice
                  checked={option === current}
                  key={keyOf(option)}
                  onChoose={() => setChosen(keyOf(option))}
                  option={option}
                />
              ))}
            </div>
          </fieldset>
        )
      })}
      <PayForm {...props} option={current} />
    </>
  )
}
