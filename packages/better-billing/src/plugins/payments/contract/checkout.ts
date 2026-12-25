/** Ce qu'un prestataire propose au payeur : ses boutons, et ce qui suit le clic. */
import { z } from 'zod'

export const paymentOption = z.object({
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
  readonly fields: Readonly<Record<string, string>>
  readonly method: string
  readonly payer: { readonly id: string; readonly type: string }
  readonly target: { readonly id: string; readonly type: string }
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
  readonly options: (asked: AskedOptions) => readonly PaymentOption[]
  readonly start: (asked: AskedStart) => Started | Promise<Started>
}
