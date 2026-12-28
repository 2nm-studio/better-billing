# Better Billing

Une bibliothèque TypeScript de facturation et d'abonnements : un cœur, et des plugins que vous composez dans **votre** application. Vos données restent dans **votre** base.

> **En développement.** Les interfaces peuvent changer avant la version 1.

```sh
pnpm add @2nm-studio/better-billing zod
```

## Manuel

La documentation en ligne n’est pas encore publiée. Le manuel complet se télécharge : [PDF](https://github.com/2nm-studio/better-billing/raw/develop/manual/better-billing-manuel.pdf) ou [EPUB](https://github.com/2nm-studio/better-billing/raw/develop/manual/better-billing-manuel.epub). Il est régénéré à partir de la documentation à chaque changement.

## Ce qu'il y a dedans

| Plugin                             | Ce qu'il fait                                                     |
| ---------------------------------- | ----------------------------------------------------------------- |
| `catalog`                          | vos produits et ce qu'ils permettent                              |
| `subscriptions`                    | plans versionnés, périodes, changements de plan, montants dus     |
| `entitlements`                     | droits, quotas, places et dépassements                            |
| `payments`                         | paiements et prestataires, dont le paiement manuel                |
| `invoicing`                        | factures, avoirs, numérotation, relances                          |
| `checkoutPortal`                   | page de paiement, avec des composants React                       |
| `notifications`, `workflows`       | messages et enchaînements                                         |
| `directory`, `branding`            | les clients et l’identité visuelle, fournis par votre application |
| `webhooks`                         | appels entrants et sortants                                       |
| `auditor`                          | qui a fait quoi                                                   |
| `openapi`, `asyncapi`, `reference` | la documentation de votre API, tirée des contrats                 |

## Les paquets

Tous portent la même version.

| Paquet                                           | Ce qu'il ajoute                                           |
| ------------------------------------------------ | --------------------------------------------------------- |
| `@2nm-studio/better-billing`                     | le cœur et les plugins ci-dessus                          |
| `@2nm-studio/better-billing-admin-portal`        | le portail d’administration, servi à `/api/billing/admin` |
| `@2nm-studio/better-billing-notchpay`            | le prestataire de paiement Notch Pay                      |
| `@2nm-studio/better-billing-invoicing-templates` | les gabarits des documents (React PDF, Typst)             |

## L'idée

- **Des contrats typés.** Chaque plugin déclare ses commandes, requêtes et événements ; `billing` les expose en TypeScript et, si vous le voulez, en HTTP.
- **Vos règles d'accès.** La bibliothèque demande à votre application qui a le droit de faire quoi.
- **Votre base.** Drizzle ou Prisma ; les tables s'ajoutent à votre schéma.

```ts
import { createBilling } from '@2nm-studio/better-billing'
import { drizzleAdapter } from '@2nm-studio/better-billing/adapters/drizzle'
import { catalog } from '@2nm-studio/better-billing/catalog'
import { entitlements } from '@2nm-studio/better-billing/entitlements'

export const billing = createBilling({
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  plugins: [catalog(), entitlements()],
})

await billing.entitlements.consume({
  customer: { type: 'company', id: 'acme' },
  beneficiary: { type: 'company', id: 'acme' }, // who uses
  product: 'messaging',
  feature: 'sms',
  amount: 100,
  operationKey: 'campagne-7',
})
```

## Travailler sur le dépôt

Node 26 et pnpm. Le `.npmrc` du dépôt vise un registre local ; sans lui, supprimez ce fichier avant d’installer.

Publier : pousser un tag `vX.Y.Z` (voir `.github/workflows/publish.yml`).

```bash
pnpm install
pnpm --filter docs dev        # documentation, http://localhost:6040
pnpm --filter playground dev  # démonstration, http://localhost:6050
pnpm build && pnpm test
pnpm manual                   # manual/*.pdf et *.epub (Chrome requis)
```

La documentation est dans `apps/docs/content/docs` : des guides, puis les choix d'architecture.

Pour contribuer : [CONTRIBUTING](CONTRIBUTING.md).

## Licence

[MIT](LICENSE) © 2NM Studio, sauf le portail d’administration (`packages/admin-portal`), sous [licence entreprise](packages/admin-portal/LICENSE) : pour l’utiliser en production, écrivez à [contact@mahmoudjoya.com](mailto:contact@mahmoudjoya.com).
