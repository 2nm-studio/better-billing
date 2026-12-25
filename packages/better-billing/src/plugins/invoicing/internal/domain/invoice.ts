/** L'agrégat facture : ses transitions, ses totaux et ce qui reste à payer. Sans base ni heure. */
import { BillingError } from '../../../../core/index.js'
import type { Amounts, DocumentContent, Line } from './calculation.js'
import { calculate } from './calculation.js'
import { allocateInOrder, exact } from './money.js'

export type InvoiceStatus = 'discarded' | 'draft' | 'open' | 'replaced' | 'settled' | 'void'

export interface InvoiceContent extends DocumentContent {
  readonly currency: string
}

export interface InvoiceLine extends Line {
  readonly dueMinor: number
}

export interface InvoiceState extends Omit<Amounts, 'lines'>, Omit<InvoiceContent, 'lines'> {
  readonly creditedMinor: number
  readonly debitedMinor: number
  readonly dueMinor: number
  readonly issuedAt?: string | undefined
  readonly lines: readonly InvoiceLine[]
  readonly number?: string | undefined
  readonly overpaidMinor: number
  readonly paidMinor: number
  readonly replacedById?: string | undefined
  readonly status: InvoiceStatus
}

export type InvoiceFact = 'issued' | 'replaced' | 'settled' | 'voided'

interface Money {
  readonly creditedMinor: number
  readonly debitedMinor: number
  readonly paidMinor: number
}

const balance = (amounts: Amounts, money: Money) => {
  const owed = exact(amounts.totalMinor + money.debitedMinor)
  const covered = exact(money.paidMinor + money.creditedMinor)
  const perLine = allocateInOrder(
    Math.min(covered, amounts.totalMinor),
    amounts.lines.map((line) => line.totalMinor),
  )
  return {
    ...money,
    dueMinor: Math.max(0, owed - covered),
    lines: amounts.lines.map((line, index) => ({
      ...line,
      dueMinor: line.totalMinor - (perLine[index] ?? 0),
    })),
    overpaidMinor: Math.max(0, covered - owed),
  }
}

const unpaid: Money = { creditedMinor: 0, debitedMinor: 0, paidMinor: 0 }

const contentState = ({ currency, discount, lines, taxes }: InvoiceContent): InvoiceState => {
  const amounts = calculate({ discount, lines, taxes })
  return {
    ...amounts,
    ...balance(amounts, unpaid),
    currency,
    discount,
    status: 'draft',
    taxes,
  }
}

export class Invoice {
  readonly #facts: InvoiceFact[] = []
  #state: InvoiceState

  private constructor(state: InvoiceState) {
    this.#state = state
  }

  static draft(content: InvoiceContent): Invoice {
    return new Invoice(contentState(content))
  }

  static restore(state: InvoiceState): Invoice {
    return new Invoice(state)
  }

  get state(): InvoiceState {
    return this.#state
  }

  /** Ce qui vient d'arriver, rendu une seule fois. */
  pullFacts(): readonly InvoiceFact[] {
    return this.#facts.splice(0)
  }

  revise(content: InvoiceContent): void {
    this.#requireDraft()
    this.#state = contentState(content)
  }

  discard(): void {
    this.#requireDraft()
    this.#state = { ...this.#state, status: 'discarded' }
  }

  issue({ at, number }: { readonly at: string; readonly number: string }): void {
    this.#requireDraft()
    if (this.#state.lines.length === 0) {
      throw new BillingError('INVOICE_EMPTY', 'an invoice needs a line to be issued')
    }
    this.#state = { ...this.#state, issuedAt: at, number, status: 'open' }
    this.#facts.push('issued')
    this.#settleWhenPaid()
  }

  /** Ce que la facture prend du montant proposé ; le reste n'est pas à elle. */
  receive(amountMinor: number): number {
    if (this.#state.status !== 'open') {
      return 0
    }
    const taken = Math.min(amountMinor, this.#state.dueMinor)
    this.#move({ paidMinor: this.#state.paidMinor + taken })
    return taken
  }

  /** Détacher de l'argent : ce qui reste « payé » est ce qui est encore sur la facture. */
  release(amountMinor: number): void {
    this.#requireIssued()
    if (amountMinor > this.#state.paidMinor) {
      throw new BillingError('REFUND_TOO_LARGE', `only ${this.#state.paidMinor} came in`)
    }
    this.#move({ paidMinor: this.#state.paidMinor - amountMinor })
  }

  void(): void {
    this.#requireUntouched()
    this.#state = { ...this.#state, status: 'void' }
    this.#facts.push('voided')
  }

  replaceBy(invoiceId: string): void {
    this.#requireUntouched()
    this.#state = { ...this.#state, replacedById: invoiceId, status: 'replaced' }
    this.#facts.push('replaced')
  }

  credit(amountMinor: number): void {
    this.#requireIssued()
    const { creditedMinor, debitedMinor, totalMinor } = this.#state
    if (creditedMinor + amountMinor > totalMinor + debitedMinor) {
      throw new BillingError('CREDIT_TOO_LARGE', `${amountMinor} is more than what is left`)
    }
    this.#move({ creditedMinor: creditedMinor + amountMinor })
  }

  debit(amountMinor: number): void {
    this.#requireIssued()
    this.#move({ debitedMinor: exact(this.#state.debitedMinor + amountMinor) })
  }

  #move(change: Partial<Money>): void {
    const { creditedMinor, debitedMinor, paidMinor } = this.#state
    this.#state = {
      ...this.#state,
      ...balance(this.#state, { creditedMinor, debitedMinor, paidMinor, ...change }),
    }
    if (this.#state.dueMinor > 0) {
      this.#state = { ...this.#state, status: 'open' }
    }
    this.#settleWhenPaid()
  }

  #settleWhenPaid(): void {
    if (this.#state.status === 'open' && this.#state.dueMinor === 0) {
      this.#state = { ...this.#state, status: 'settled' }
      this.#facts.push('settled')
    }
  }

  #requireDraft(): void {
    if (this.#state.status !== 'draft') {
      throw new BillingError('INVOICE_NOT_DRAFT', `the invoice is ${this.#state.status}`)
    }
  }

  #requireIssued(): void {
    const { status } = this.#state
    if (status !== 'open' && status !== 'settled') {
      throw new BillingError('INVOICE_NOT_ISSUED', `the invoice is ${status}`)
    }
  }

  #requireUntouched(): void {
    this.#requireIssued()
    const { creditedMinor, debitedMinor, paidMinor, status } = this.#state
    if (paidMinor > 0) {
      throw new BillingError('INVOICE_HAS_SETTLEMENT', 'money already came in')
    }
    if (creditedMinor > 0 || debitedMinor > 0) {
      throw new BillingError('INVOICE_HAS_ADJUSTMENT', 'the invoice already has a correction')
    }
    if (status !== 'open') {
      throw new BillingError('INVOICE_NOT_ISSUED', `the invoice is ${status}`)
    }
  }
}
