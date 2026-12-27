# @2nm-studio/better-billing-react-pdf

Les documents PDF de [Better Billing](https://github.com/2nm-studio/better-billing), dessinés avec `@react-pdf/renderer` : devis, facture, avoir, note de débit, reçu et remboursement.

## Installer

```sh
pnpm add @2nm-studio/better-billing @2nm-studio/better-billing-react-pdf zod @react-pdf/renderer react
```

## Brancher

```ts
import { reactPdfRenderer } from '@2nm-studio/better-billing-react-pdf'

invoicing({ renderers: [reactPdfRenderer()], storage /* … */ })
```

## Vos gabarits

Un gabarit (`DocumentTemplate`) est une fonction sans hooks qui reçoit `{ data }` et rend un `<Document>`. Les gabarits fournis s’importent : `Invoice`, `Quote`, `CreditNote`, `DebitNote`, `Receipt`, `Refund`.

Le fichier porte la date du document : les mêmes données donnent le même fichier.

La police Inter est fournie avec sa licence (`fonts/LICENSE`).

[Manuel de la facturation](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/invoicing.mdx) · MIT © 2NM Studio
