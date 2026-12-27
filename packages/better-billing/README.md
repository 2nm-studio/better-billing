# @2nm-studio/better-billing

Une bibliothèque TypeScript de facturation et d'abonnements : un cœur, et des plugins que vous composez dans **votre** application. Vos données restent dans **votre** base.

> **En développement.** Les interfaces peuvent changer avant la version 1.

## Installer

```sh
pnpm add @2nm-studio/better-billing zod
```

Puis, selon votre application : `drizzle-orm` ou `@prisma/client` ; `react` et `react-international-phone` pour la page de paiement.

## Composer

```ts
import { createBilling } from '@2nm-studio/better-billing'
import { drizzleAdapter } from '@2nm-studio/better-billing/adapters/drizzle'
import { checkout } from '@2nm-studio/better-billing/checkout'
import { payments } from '@2nm-studio/better-billing/payments'
import { manualProvider } from '@2nm-studio/better-billing/payments/manual'
import { notchPayProvider } from '@2nm-studio/better-billing-notchpay'

export const billing = createBilling({
  publicUrl: 'https://exemple.cm',
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  // Refus par défaut : cette fonction dit qui a le droit de faire quoi.
  authorize: ({ caller }) => caller.type === 'staff',
  plugins: [
    payments({
      providers: [
        manualProvider({ instructions: () => ({ format: 'text', value: 'IBAN …' }) }),
        notchPayProvider({
          publicKey: process.env.NOTCHPAY_PUBLIC_KEY!,
          webhookHashKey: process.env.NOTCHPAY_HASH_KEY,
        }),
      ],
    }),
    checkout({ page: '/payer' }),
  ],
})
```

## Les tables

`drizzleSchema` (ou `prismaSchema`) écrit les tables des plugins choisis ; vos migrations restent les vôtres.

```ts
import { drizzleSchema } from '@2nm-studio/better-billing/adapters/drizzle'

writeFileSync('billing-schema.ts', drizzleSchema({ plugins }, { provider: 'pg' }))
```

## HTTP et tâches

```ts
// Une seule route pour tous les plugins, sous /api/billing.
billing.$handler(request, { caller }) // `null` sans session

// Vos tâches planifiées (ici : vérifier les paiements en cours).
await billing.$schedule(scheduler)
```

Notch Pay vit dans son paquet, `@2nm-studio/better-billing-notchpay`. Déclarez chez eux `/api/billing/webhooks/payments/notchpay` sur votre domaine ; il demande le plugin `webhooks` avec `notchPayWebhook()`. La signature est vérifiée.

## Depuis une autre application

```sh
pnpm exec better-billing client                  # depuis le projet qui contient billing.ts
pnpm exec better-billing client -u https://votre-serveur/api/billing/openapi/document
```

`createBillingClient` (`@2nm-studio/better-billing/client`) donne alors les mêmes appels, typés.

## Les plugins

| Plugin                             | Ce qu'il fait                                                     |
| ---------------------------------- | ----------------------------------------------------------------- |
| `catalog`                          | vos produits et ce qu'ils permettent                              |
| `subscriptions`                    | plans versionnés, périodes, changements de plan                   |
| `entitlements`                     | droits, quotas, places et dépassements                            |
| `payments`                         | paiements et prestataires : manuel, Notch Pay                     |
| `invoicing`                        | factures, avoirs, numérotation, relances                          |
| `checkout`                         | page de paiement, avec des composants React                       |
| `notifications`, `workflows`       | messages et enchaînements                                         |
| `directory`, `branding`            | les clients et l’identité visuelle, fournis par votre application |
| `webhooks`                         | appels entrants et sortants                                       |
| `auditor`                          | qui a fait quoi                                                   |
| `openapi`, `asyncapi`, `reference` | la documentation de votre API                                     |

## Portail d’administration

```ts
import { adminPortal } from '@2nm-studio/better-billing-admin-portal'

// Avec les plugins `directory` et `branding` ; ouvert selon `authorize`.
plugins: [directory(people), branding({ brand }), adminPortal()]
```

Documents PDF : `@2nm-studio/better-billing-react-pdf`.

## Licence

MIT © 2NM Studio
