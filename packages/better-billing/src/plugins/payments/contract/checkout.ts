/** Ce qu'un prestataire propose au payeur : ses boutons, et ce qui suit le clic. */
import { z } from 'zod'

export const paymentOption = z.object({
  /** La pastille qui distingue deux comptes : « Démo », « Zone CFA ». */
  badge: z.string().optional(),
  family: z.enum(['mobile_money', 'card', 'bank', 'cash']),
  /** Ce que le payeur saisit avant de payer. */
  /** ISO 3166-1 : préremplit l'indicatif du numéro de téléphone. */
  country: z.string().optional(),
  fields: z.array(z.object({ label: z.string(), name: z.string() })),
  instructions: z
    .object({ format: z.enum(['text', 'markdown', 'html']), value: z.string() })
    .nullable(),
  label: z.string(),
  logo: z.string().optional(),
  /** Le moyen, pays compris : `orange_money_cm` n'est pas `orange_money_ci`. */
  method: z.string().min(1),
  /** La mention sous le bouton : « via Notch Pay ». */
  via: z.string().optional(),
  /** Le logo de qui traite, montré à côté de la mention. */
  viaLogo: z.string().optional(),
})
export type PaymentOption = z.infer<typeof paymentOption>

export interface AskedOptions {
  readonly amountMinor: number
  readonly currency: string
}

export interface AskedStart extends AskedOptions {
  /** Présent quand le prestataire déclare `attempt` : notre référence chez lui. */
  readonly attemptId?: string | undefined
  readonly fields: Readonly<Record<string, string>>
  readonly method: string
  readonly payer: { readonly id: string; readonly type: string }
  readonly target: { readonly id: string; readonly type: string }
}

/** Un prestataire à distance : la tentative est enregistrée avant qu'on l'appelle. */
export interface Attempting {
  /** L'état de la tentative pendant l'appel. */
  readonly opening: string
  /** L'état si `start` échoue : rien n'a été débité. */
  readonly refused: string
}

export interface Started {
  /** L'état où la tentative commence, parmi ceux du prestataire. */
  readonly providerStatus: string
  /** Où envoyer le payeur. */
  readonly redirectUrl?: string | undefined
  readonly reference?: string | undefined
}

/** `start` peut appeler le prestataire : il est joué hors de toute transaction. */
export interface ProviderCheckout {
  readonly attempt?: Attempting | undefined
  readonly options: (asked: AskedOptions) => readonly PaymentOption[]
  readonly start: (asked: AskedStart) => Started | Promise<Started>
}
