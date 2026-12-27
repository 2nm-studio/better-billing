/** Indicatif à gauche, numéro à droite ; le formulaire reçoit le numéro international. */
import { defaultCountries, parseCountry, usePhoneInput } from 'react-international-phone'
import { flagOf } from './phone.js'

const names = new Intl.DisplayNames(['fr'], { type: 'region' })

const COUNTRIES = defaultCountries
  .map((data) => {
    const { dialCode, iso2 } = parseCountry(data)
    return { dialCode, iso2, name: names.of(iso2.toUpperCase()) ?? iso2 }
  })
  .toSorted((a, b) => a.name.localeCompare(b.name, 'fr'))

export const PhoneInput = ({
  initial,
  label,
  name,
}: {
  readonly initial: string | undefined
  readonly label: string
  readonly name: string
}) => {
  const phone = usePhoneInput({
    defaultCountry: initial?.toLowerCase() ?? 'cm',
    // L'indicatif est déjà affiché à gauche.
    disableDialCodeAndPrefix: true,
  })
  const { dialCode, iso2 } = phone.country
  return (
    <>
      <legend>{label}</legend>
      <span className="bb-group">
        <span className="bb-dial">
          <span aria-hidden="true">
            {flagOf(iso2)} +{dialCode}
          </span>
          <select
            aria-label="Indicatif du pays"
            onChange={(event) => phone.setCountry(event.target.value)}
            value={iso2}
          >
            {COUNTRIES.map((country) => (
              <option key={country.iso2} value={country.iso2}>
                {country.name} (+{country.dialCode})
              </option>
            ))}
          </select>
        </span>
        <input
          aria-label={label}
          autoComplete="tel-national"
          inputMode="tel"
          minLength={6}
          onChange={phone.handlePhoneValueChange}
          ref={phone.inputRef}
          required
          type="tel"
          value={phone.inputValue}
        />
        <input name={name} type="hidden" value={phone.phone} />
      </span>
    </>
  )
}
