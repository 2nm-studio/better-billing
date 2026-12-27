/** Les réglages des documents : présentation, moteurs et stockage. */
import type { Ref } from '../../../../core/index.js'
import { BillingError } from '../../../../core/index.js'
import type {
  DocumentColors,
  DocumentKind,
  DocumentRenderer,
  DocumentStorage,
  Logo,
  Template,
  TemplateFormat,
  Templates,
} from '../../contract/documents.js'

export interface DocumentOptions {
  readonly colors?: DocumentColors | undefined
  /** La langue des montants et des dates ; `fr-FR` par défaut. */
  readonly locale?: string | undefined
  readonly logo?:
    | Logo
    | ((context: { readonly issuer: Ref }) => Logo | undefined | Promise<Logo | undefined>)
    | undefined
  /** L'adresse de la page de paiement d'une facture à payer. */
  readonly paymentUrl?:
    | ((context: {
        readonly invoiceId: string
      }) => string | undefined | Promise<string | undefined>)
    | undefined
  readonly renderers?: readonly DocumentRenderer[] | undefined
  readonly storage?: DocumentStorage | undefined
  readonly templates?: Templates | undefined
  readonly variables?: Variables | undefined
}

/** Ce que sait une fonction de `variables` du document qu'elle habille. */
export interface VariablesContext {
  /** Ce qui reste à payer d'une facture ; sinon le montant du document. */
  readonly amountMinor: number
  readonly currency: string
  readonly documentType: DocumentKind
  readonly issuer: Ref
  readonly recipient: Ref
}

/** Les textes libres des gabarits : fixes, ou écrits pour chaque document. */
export type Variables =
  | Readonly<Record<string, string>>
  | ((
      context: VariablesContext,
    ) => Readonly<Record<string, string>> | Promise<Readonly<Record<string, string>>>)

const EXTENSIONS: Readonly<Record<string, TemplateFormat>> = {
  js: 'jsx',
  jsx: 'jsx',
  mjs: 'jsx',
  tsx: 'jsx',
  typ: 'typst',
}

export const formatOf = (template: Template): TemplateFormat | undefined =>
  template.format ?? EXTENSIONS[template.file?.split('.').at(-1) ?? '']

/** Le gabarit choisi, sinon celui du premier moteur, avec le moteur qui le dessine. */
export const drawerOf = (
  { renderers = [], templates }: DocumentOptions,
  kind: DocumentKind,
): { readonly renderer: DocumentRenderer; readonly template: Template } | undefined => {
  const chosen = templates?.[kind]
  const template =
    chosen && 'documents' in chosen
      ? chosen.documents[kind]
      : (chosen ?? renderers[0]?.defaults[kind])
  if (!template) {
    return
  }
  const format = formatOf(template)
  const renderer = renderers.find((candidate) => candidate.format === format)
  return renderer && { renderer, template: { ...template, format } }
}

const DOCUMENT_KINDS = [
  'invoice',
  'quote',
  'receipt',
  'credit-note',
  'debit-note',
  'refund',
] as const

export const checkDocumentOptions = (options: DocumentOptions): void => {
  for (const kind of DOCUMENT_KINDS) {
    if (options.templates?.[kind] && !drawerOf(options, kind)) {
      throw new BillingError('SETTINGS_INVALID', `invoicing.templates.${kind}`)
    }
  }
}
