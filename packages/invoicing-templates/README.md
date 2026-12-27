# @2nm-studio/better-billing-invoicing-templates

Les gabarits des documents de `invoicing` : facture, devis, reçu, avoir, note de débit et pièce de caisse.

| Thème     | Moteur    | Style                                         |
| --------- | --------- | --------------------------------------------- |
| `aurora`  | React PDF | aéré, blocs arrondis                          |
| `orion`   | React PDF | registre : bandeau, tableau rayé              |
| `citrine` | Typst     | lettre : centré, empattements, ocre           |
| `onyx`    | Typst     | grille : colonne d’identité, grandes graisses |

Installez seulement le moteur que vous utilisez.

```sh
pnpm add @2nm-studio/better-billing-invoicing-templates @react-pdf/renderer react
# ou
pnpm add @2nm-studio/better-billing-invoicing-templates @myriaddreamin/typst-ts-node-compiler
```

```ts
import {
  reactRenderer,
  reactTemplates,
} from '@2nm-studio/better-billing-invoicing-templates/react-pdf'
import { typstRenderer, typstTemplates } from '@2nm-studio/better-billing-invoicing-templates/typst'

invoicing({
  renderers: [reactRenderer(), typstRenderer()],
  templates: { invoice: reactTemplates.orion, quote: typstTemplates.onyx },
  storage /* … */,
})
```

Sans ligne pour un document, le premier moteur le dessine avec son premier thème (`aurora` ou `citrine`).
