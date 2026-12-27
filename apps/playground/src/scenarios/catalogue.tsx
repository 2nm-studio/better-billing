// Cochez ce dont vous avez besoin : le code à écrire suit.
import { useStored } from './scenario.js'

const BB = '@2nm-studio/better-billing'

const PLUGINS = [
  ['catalog', 'Décrire ce que vous vendez', `${BB}/catalog`, 'catalog()'],
  ['payments', 'Encaisser', `${BB}/payments`, 'payments({ providers: [manualProvider()] })'],
  ['checkoutPortal', 'Page de paiement hébergée', `${BB}/checkout-portal`, 'checkoutPortal()'],
  [
    'invoicing',
    'Devis, factures, avoirs',
    `${BB}/invoicing`,
    'invoicing({ /* issuer, currencies… */ })',
  ],
  ['subscriptions', 'Abonnements et essais', `${BB}/subscriptions`, 'subscriptions()'],
  ['entitlements', 'Droits, places, quotas', `${BB}/entitlements`, 'entitlements()'],
  [
    'notifications',
    'Messages envoyés au client',
    `${BB}/notifications`,
    'notifications({ channels: [email] })',
  ],
  ['workflows', 'Relances dans le temps', `${BB}/workflows`, 'workflows([/* vos relances */])'],
  ['webhooks', 'Parler aux autres logiciels', `${BB}/webhooks`, 'webhooks({ sends, secret })'],
  [
    'directory',
    'Vos clients, sans les recopier',
    `${BB}/directory`,
    'directory({ user: { get } })',
  ],
  ['auditor', 'Journal de qui a fait quoi', `${BB}/auditor`, 'auditor()'],
  ['branding', 'Votre nom et vos couleurs', `${BB}/branding`, 'branding({ brand: { name } })'],
  [
    'adminPortal',
    'Portail d’administration (licence entreprise)',
    `${BB}-admin-portal`,
    'adminPortal()',
  ],
] as const

const codeOf = (chosen: readonly (typeof PLUGINS)[number][]) =>
  [
    `import { createBilling } from '${BB}'`,
    ...chosen.map(([name, , from]) => `import { ${name} } from '${from}'`),
    '',
    'export const billing = createBilling({',
    '  authorize,',
    '  database,',
    '  plugins: [',
    ...chosen.map(([, , , call]) => `    ${call},`),
    '  ],',
    '})',
  ].join('\n')

export const Catalogue = () => {
  const [stored, setStored] = useStored('composition.plugins')
  const names = (stored || 'catalog,payments,invoicing').split(',')
  const chosen = PLUGINS.filter(([name]) => names.includes(name))
  return (
    <>
      <fieldset>
        <legend>Votre besoin</legend>
        {PLUGINS.map(([name, label]) => (
          <label className="switch" key={name}>
            <input
              checked={names.includes(name)}
              onChange={() =>
                setStored(
                  (names.includes(name)
                    ? names.filter((other) => other !== name)
                    : [...names, name]
                  ).join(','),
                )
              }
              type="checkbox"
            />
            {label} <code>{name}</code>
          </label>
        ))}
      </fieldset>
      <pre>
        <code>{codeOf(chosen)}</code>
      </pre>
    </>
  )
}
