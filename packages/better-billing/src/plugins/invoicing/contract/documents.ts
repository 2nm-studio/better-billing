/** Ce qu'un moteur, un stockage et un gabarit se disent. */

import type { Ref } from '../../../core/index.js'
import type { Address, Profile } from '../../directory/contract/index.js'

export type DocumentKind = 'credit-note' | 'debit-note' | 'invoice' | 'quote' | 'receipt' | 'refund'
export type TemplateFormat = 'jsx' | 'typst'
export type DocumentState = 'open' | 'paid' | 'voided'

export interface Template {
  readonly file?: string | undefined
  /** Absent : déduit de l'extension de `file`. */
  readonly format?: TemplateFormat | undefined
  /** Le nom du thème, ou celui de votre gabarit : il est gardé avec chaque PDF. */
  readonly name: string
  readonly value?: unknown
}

/** Des gabarits d'un même style. Il ne dessine que les documents qu'il couvre. */
export interface Theme<Covered extends DocumentKind = DocumentKind> {
  readonly documents: Readonly<Record<Covered, Template> & Partial<Record<DocumentKind, Template>>>
  readonly name: string
}

export type Templates = { readonly [Kind in DocumentKind]?: Template | Theme<Kind> | undefined }

export interface DocumentRenderer {
  readonly defaults: Readonly<Record<DocumentKind, Template>>
  readonly format: TemplateFormat
  readonly render: (template: Template, data: DocumentData) => Promise<Uint8Array>
}

export interface DocumentStorage {
  readonly get: (key: string) => Promise<Uint8Array | undefined>
  readonly put: (key: string, bytes: Uint8Array) => Promise<void>
}

export interface DocumentColors {
  readonly primary?: string | undefined
  readonly secondary?: string | undefined
}

/** Une adresse `https`, une image `data:`, ou les octets d'un fichier. */
export type Logo = string | Uint8Array

export interface Signatory {
  readonly address?: Address | undefined
  readonly emails: Profile['emails']
  /** Le même que `name`. */
  readonly fullName: string
  readonly kind: Profile['kind']
  /** Le nom et le numéro fiscal, sur une ligne. */
  readonly legal: string
  /** Adresse, téléphones puis e-mails, prêts à imprimer ; rien pour ce qui manque. */
  readonly lines: readonly string[]
  /** Les champs exigés que la fiche n'a pas : un brouillon ou un devis peut en avoir. */
  readonly missing: readonly string[]
  readonly name: string
  readonly phones: Profile['phones']
  readonly taxId?: string | undefined
}

/** Ce que reçoit un gabarit : tout est déjà mis en forme. */
export interface DocumentData {
  readonly amount?: string | undefined
  readonly colors: DocumentColors
  readonly dueOn?: string | undefined
  /** L'instant du document, pour la date du fichier. */
  readonly issuedAt: string
  readonly issuedOn: string
  readonly issuer: Signatory
  readonly lines: readonly {
    readonly amount: string
    readonly label: string
    readonly note: string
    readonly quantity: number
    readonly unit: string
  }[]
  readonly logo?: string | undefined
  /** Pièce de caisse : le moyen, en toutes lettres. */
  readonly method?: string | undefined
  readonly number: string
  readonly paidOn?: string | undefined
  readonly paymentUrl?: string | undefined
  /** Avoir, note de débit, pièce de caisse : pourquoi. */
  readonly reason?: string | undefined
  readonly recipient: Signatory
  readonly reference?: string | undefined
  readonly settles?:
    | {
        readonly due: string
        readonly number: string
        readonly paid: string
        readonly total: string
      }
    | undefined
  readonly state: DocumentState
  readonly total: string
  readonly totals: readonly (readonly [string, string])[]
  readonly validUntil?: string | undefined
  readonly variables: Readonly<Record<string, string>>
  readonly voidedOn?: string | undefined
}

export interface PartyContent {
  readonly details: Readonly<Record<string, unknown>> | null
  readonly ref: Ref
}

export interface LineContent {
  readonly amountMinor: number
  readonly description: string
  readonly discountMinor: number
  readonly quantity: number
  readonly unitAmountMinor: number
}

/** Les données figées : ce que `contentHash` couvre. */
export interface DocumentContent {
  readonly amountMinor?: number | undefined
  readonly currency: string
  readonly discountMinor: number
  readonly dueOn?: string | null | undefined
  readonly invoice?:
    | {
        readonly dueMinor: number
        readonly number: string
        readonly paidMinor: number
        readonly totalMinor: number
      }
    | undefined
  readonly issuedAt: string
  readonly issuer: PartyContent
  readonly lines: readonly LineContent[]
  readonly method?: 'bank' | 'cash' | 'mobile_money' | 'other' | undefined
  readonly netMinor: number
  readonly number: string
  readonly paidAt?: string | undefined
  readonly paymentId?: string | undefined
  readonly reason?: string | undefined
  readonly recipient: PartyContent
  readonly state: DocumentState
  readonly taxes: readonly {
    readonly amountMinor: number
    readonly label: string
    readonly rateBp: number
  }[]
  readonly totalMinor: number
  readonly validUntil?: string | null | undefined
  readonly voidedAt?: string | undefined
}
