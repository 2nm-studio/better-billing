# Better Billing

Une bibliothèque TypeScript de facturation et d'abonnements : un cœur, et des plugins que vous composez dans **votre** application. Vos données restent dans **votre** base.

> **En développement.** Le paquet n'est pas encore publié sur npm, et les interfaces peuvent changer.

## Ce qu'il y a dedans

| Plugin                             | Ce qu'il fait                                                 |
| ---------------------------------- | ------------------------------------------------------------- |
| `catalog`                          | vos produits et ce qu'ils permettent                          |
| `subscriptions`                    | plans versionnés, périodes, changements de plan, montants dus |
| `entitlements`                     | droits, quotas, places et dépassements                        |
| `payments`                         | paiements et prestataires, dont le paiement manuel            |
| `invoicing`                        | factures, avoirs, numérotation, relances                      |
| `checkout`                         | page de paiement, avec des composants React                   |
| `notifications`, `workflows`       | messages et enchaînements                                     |
| `openapi`, `asyncapi`, `reference` | la documentation de votre API, tirée des contrats             |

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
  product: 'messaging',
  feature: 'sms',
  amount: 100,
  operationKey: 'campagne-7',
})
```

## Travailler sur le dépôt

Node 26 et pnpm.

```bash
pnpm install
pnpm --filter docs dev        # documentation, http://localhost:6040
pnpm --filter playground dev  # démonstration, http://localhost:6050
pnpm build && pnpm test
```

La documentation est dans `apps/docs/content/docs` : des guides, puis les choix d'architecture.

## Licence

[MIT](LICENSE) © 2NM Studio
