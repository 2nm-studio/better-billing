# @2nm-studio/better-billing-invoicing-templates

Les gabarits PDF des documents de `invoicing`, le plugin de facturation de [Better Billing](https://github.com/2nm-studio/better-billing).

## Ce qu’il fait

- Six documents : facture, devis, reçu, avoir, note de débit et remboursement.
- Quatre thèmes, sur deux moteurs :

| Thème     | Moteur    | Style                                         |
| --------- | --------- | --------------------------------------------- |
| `aurora`  | React PDF | aéré, blocs arrondis                          |
| `orion`   | React PDF | registre : bandeau, tableau rayé              |
| `citrine` | Typst     | lettre : centré, empattements, ocre           |
| `onyx`    | Typst     | grille : colonne d’identité, grandes graisses |

- Un thème par type de document, les deux moteurs ensemble si vous voulez.
- Vos propres gabarits, à côté des thèmes fournis.
- Les mêmes données donnent le même fichier : la date du PDF est celle du document.
- Les polices des gabarits Typst sont dans le paquet.

## Installer

Seulement le moteur que vous utilisez :

```sh
pnpm add @2nm-studio/better-billing-invoicing-templates @react-pdf/renderer react
# ou
pnpm add @2nm-studio/better-billing-invoicing-templates @myriaddreamin/typst-ts-node-compiler
```

## Brancher

```ts
import { invoicing } from '@2nm-studio/better-billing/invoicing'
import { folderStorage } from '@2nm-studio/better-billing/invoicing/storage/folder'
import {
  reactRenderer,
  reactTemplates,
} from '@2nm-studio/better-billing-invoicing-templates/react-pdf'
import { typstRenderer, typstTemplates } from '@2nm-studio/better-billing-invoicing-templates/typst'

invoicing({
  renderers: [reactRenderer(), typstRenderer()],
  templates: { invoice: reactTemplates.orion, quote: typstTemplates.onyx },
  storage: folderStorage('./documents'),
})
```

Sans ligne pour un document, le premier moteur le dessine avec son premier thème (`aurora` ou `citrine`).

## Personnaliser

`invoicing` passe aux gabarits :

| Option       | Effet                                                         |
| ------------ | ------------------------------------------------------------- |
| `logo`       | adresse, `data:`, octets, ou une fonction selon l’émetteur    |
| `colors`     | `{ primary: '#4338CA' }`                                      |
| `paymentUrl` | le lien de règlement porté par la facture                     |
| `variables`  | les textes « Comment payer » et conditions, fixes ou calculés |
| `locale`     | la langue des montants et des dates, `fr-FR` par exemple      |

Votre gabarit : un fichier `.typ`, ou un module dont l’export par défaut rend un `<Document>` de React PDF, sans hooks.

```ts
templates: { invoice: { name: 'maison', file: './facture.typ' } }
```

[Manuel de la facturation](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/invoicing.mdx) · MIT © 2NM Studio
