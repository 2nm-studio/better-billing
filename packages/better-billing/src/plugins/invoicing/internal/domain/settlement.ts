/** Un argent reçu : il s'impute au plus à hauteur de ce qui en reste. */
import type { Invoice } from './invoice.js'

export class Settlement {
  #available: number

  private constructor(available: number) {
    this.#available = available
  }

  static restore({ availableMinor }: { readonly availableMinor: number }): Settlement {
    return new Settlement(availableMinor)
  }

  get availableMinor(): number {
    return this.#available
  }

  /** Ce que la facture prend ; le reste demeure disponible. */
  imputeTo(invoice: Invoice): number {
    const taken = invoice.receive(this.#available)
    this.#available -= taken
    return taken
  }
}
