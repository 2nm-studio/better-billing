/** Ce que le payeur lit quand un appel est refusé ; le code reste dans les journaux. */
const UNAVAILABLE = "Ce moyen de paiement n'est pas disponible. Choisissez un autre moyen."
const RETRY = "L'opération n'a pas abouti. Réessayez dans un instant."

const MESSAGES: ReadonlyMap<string, string> = new Map([
  ['AMOUNT_REFUSED', 'Ce montant n’est pas accepté. Corrigez-le puis réessayez.'],
  ['ATTEMPT_IN_PROGRESS', 'Un paiement est déjà en cours. Attendez sa confirmation.'],
  ['CURRENCY_REFUSED', UNAVAILABLE],
  ['OPTION_UNKNOWN', UNAVAILABLE],
  ['PAYMENT_REFUSED', 'Paiement refusé. Vérifiez votre saisie ou choisissez un autre moyen.'],
  ['PHONE_REQUIRED', 'Indiquez votre numéro de téléphone.'],
  ['PROVIDER_BUSY', 'Le service de paiement est occupé. Réessayez dans un instant.'],
  ['PROVIDER_MISCONFIGURED', UNAVAILABLE],
  ['REFERENCE_REQUIRED', 'Indiquez la référence de votre transaction.'],
  ['REFERENCE_USED', 'Cette référence a déjà été déclarée. Vérifiez votre saisie.'],
  ['SESSION_CLOSED', "Ce lien n'accepte plus de paiement."],
])

export const messageOf = (error: unknown): string =>
  (error instanceof Error && 'code' in error && MESSAGES.get(String(error.code))) || RETRY
