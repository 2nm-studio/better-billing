/** Le « non » d'un plugin, que l'appelant a le droit de lire. */
export class BillingError extends Error {
  override readonly name = 'BillingError'
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}
