/** L'agrégat devis : une proposition datée, qui ne devient facture qu'une fois. */
import { BillingError } from '../../../../core/index.js'
import type { Amounts, DocumentContent } from './calculation.js'
import { calculate } from './calculation.js'

export type QuoteStatus = 'cancelled' | 'converted' | 'discarded' | 'draft' | 'open'

export interface QuoteContent extends DocumentContent {
  readonly currency: string
  readonly validUntil?: string | undefined
}

export interface QuoteState extends Omit<Amounts, 'lines'>, Omit<QuoteContent, 'lines'> {
  readonly invoiceId?: string | undefined
  readonly issuedAt?: string | undefined
  readonly lines: Amounts['lines']
  readonly number?: string | undefined
  readonly status: QuoteStatus
}

const contentState = (content: QuoteContent): QuoteState => {
  const { currency, discount, taxes, validUntil } = content
  return { ...calculate(content), currency, discount, status: 'draft', taxes, validUntil }
}

export class Quote {
  #state: QuoteState

  private constructor(state: QuoteState) {
    this.#state = state
  }

  static draft(content: QuoteContent): Quote {
    return new Quote(contentState(content))
  }

  static restore(state: QuoteState): Quote {
    return new Quote(state)
  }

  get state(): QuoteState {
    return this.#state
  }

  revise(content: QuoteContent): void {
    this.#requireDraft()
    this.#state = contentState(content)
  }

  discard(): void {
    this.#requireDraft()
    this.#state = { ...this.#state, status: 'discarded' }
  }

  issue({ at, number }: { readonly at: string; readonly number: string }): void {
    this.#requireDraft()
    this.#state = { ...this.#state, issuedAt: at, number, status: 'open' }
  }

  cancel(): void {
    this.#requireOpen()
    this.#state = { ...this.#state, status: 'cancelled' }
  }

  /** `today` : le jour du calendrier chez l'émetteur ; le dernier jour compte. */
  convert({ invoiceId, today }: { readonly invoiceId: string; readonly today: string }): void {
    this.#requireOpen()
    const { validUntil } = this.#state
    if (validUntil !== undefined && today > validUntil) {
      throw new BillingError('QUOTE_EXPIRED', `the quote was valid until ${validUntil}`)
    }
    this.#state = { ...this.#state, invoiceId, status: 'converted' }
  }

  #requireDraft(): void {
    if (this.#state.status !== 'draft') {
      throw new BillingError('QUOTE_NOT_DRAFT', `the quote is ${this.#state.status}`)
    }
  }

  #requireOpen(): void {
    if (this.#state.status !== 'open') {
      throw new BillingError('QUOTE_NOT_OPEN', `the quote is ${this.#state.status}`)
    }
  }
}
