/** Le volet de droite quand il n'y a plus rien à saisir : où en est le paiement. */
import type { SessionView } from '../contract/index.js'
import { money } from './format.js'
import { Icon } from './options.js'
import { STYLES } from './styles.js'

type Settled = 'cancelled' | 'expired' | 'paid' | 'processing'

const CHECK = 'M5 12.5l4.5 4.5L19 7.5'
const CLOCK = 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18'

const SCREENS: Record<Settled, { icon: string; title: string }> = {
  cancelled: { icon: 'M7 7l10 10M17 7 7 17', title: 'Ce lien a été annulé' },
  expired: { icon: CLOCK, title: 'Ce lien a expiré' },
  paid: { icon: CHECK, title: 'Paiement reçu' },
  processing: { icon: CLOCK, title: 'Vérification en cours' },
}

const detailOf = (state: Settled, view: SessionView, merchant: string): string => {
  if (state === 'paid') {
    return `Merci, tout est réglé auprès de ${merchant}.`
  }
  if (state === 'processing') {
    const waiting = view.payments
      .filter(({ status }) => status === 'processing')
      .reduce((sum, { amountMinor }) => sum + amountMinor, 0)
    return `${money(waiting, view.currency)} en attente de confirmation.`
  }
  return `Demandez un nouveau lien à ${merchant}.`
}

const STEPS = [
  { label: 'Paiement transmis', progress: 'done' },
  { label: 'Confirmation', progress: 'current' },
  { label: 'Reçu disponible', progress: 'next' },
] as const

export const Status = ({
  merchant,
  state,
  view,
}: {
  readonly merchant: string
  readonly state: Settled
  readonly view: SessionView
}) => (
  <div aria-live="polite" className="bb-state" data-state={state}>
    <span className="bb-seal">
      <Icon path={SCREENS[state].icon} />
    </span>
    <h2>{SCREENS[state].title}</h2>
    <p>{detailOf(state, view, merchant)}</p>
    {state === 'processing' ? (
      <>
        <ol className="bb-steps">
          {STEPS.map(({ label, progress }) => (
            <li
              aria-current={progress === 'current' ? 'step' : undefined}
              data-progress={progress}
              key={label}
            >
              <span>{progress === 'done' ? <Icon path={CHECK} /> : null}</span>
              {label}
            </li>
          ))}
        </ol>
        <small>Cette page se met à jour toute seule, vous pouvez la laisser ouverte.</small>
      </>
    ) : null}
  </div>
)

/** La page quand il n'y a pas encore, ou pas du tout, de session à montrer. */
export const Notice = ({ children }: { readonly children: string }) => (
  <div className="bb-pay">
    <style href="bb-checkout" precedence="default">
      {STYLES}
    </style>
    <div className="bb-card">
      <p aria-live="polite" className="bb-pane bb-headline" role="status">
        {children}
      </p>
    </div>
  </div>
)
