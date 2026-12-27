/** Ce que le serveur donne aux écrans : des mots et des montants, jamais un objet de Billing. */
export const DATA_HEADER = 'x-admin-data'

export type SectionId = 'customers' | 'invoices' | 'overview' | 'payments'

export interface ShellData {
  readonly brand: {
    readonly logo: string | null
    readonly name: string
    readonly primary: string | null
  }
  readonly sections: readonly SectionId[]
  readonly subtitle: string | null
  readonly title: string | null
}

export interface PaymentRowData {
  readonly amountMinor: number
  /** La tentative en vérification que cette personne peut trancher. */
  readonly checking: { readonly attemptId: string; readonly provider: string } | null
  readonly createdAt: string
  readonly currency: string
  readonly id: string
  readonly payer: string
  readonly status: string
}

export interface InvoiceRowData {
  readonly currency: string
  readonly dueMinor: number
  readonly id: string
  readonly number: string | null
  readonly recipient: string
  readonly status: string
  readonly totalMinor: number
}

export interface CustomerRowData {
  readonly email: string | null
  readonly id: string
  readonly name: string
  readonly type: string
}

export interface OverviewData {
  readonly counts: readonly { readonly section: SectionId; readonly waiting: number }[]
}

export interface Listed<Row> {
  readonly rows: readonly Row[]
}
