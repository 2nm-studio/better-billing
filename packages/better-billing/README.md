# @2nm-studio/better-billing

Une bibliothèque TypeScript de facturation et d'abonnements : un cœur, et des plugins que vous composez dans **votre** application. Vos données restent dans **votre** base.

> **En développement.** Les interfaces peuvent changer avant la version 1.

## Manuel

La documentation en ligne n’est pas encore publiée. Le manuel complet se télécharge : [PDF](https://github.com/2nm-studio/better-billing/raw/develop/manual/better-billing-manuel.pdf) ou [EPUB](https://github.com/2nm-studio/better-billing/raw/develop/manual/better-billing-manuel.epub). Il est régénéré à partir de la documentation à chaque changement.

## Installer

```sh
pnpm add @2nm-studio/better-billing zod
```

Puis, selon votre application : `drizzle-orm` ou `@prisma/client` ; `react` et `react-international-phone` pour la page de paiement.

## Composer

```ts
import { createBilling } from '@2nm-studio/better-billing'
import { drizzleAdapter } from '@2nm-studio/better-billing/adapters/drizzle'
import { checkoutPortal } from '@2nm-studio/better-billing/checkout-portal'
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
    checkoutPortal(), // la page de paiement est fournie
  ],
})
```

## La page de paiement

Deux cas :

- **La page de Billing** (par défaut) : vous n'écrivez aucun écran, le lien mène à `/api/billing/checkout/{jeton}`. `basePath` ou `relativePath` la déplacent.
- **Votre page** : vous la codez, par exemple avec `<CheckoutPage />`, et `page` dit où elle se trouve pour que le lien y mène. Billing ne la crée pas.

```ts
checkoutPortal() // page de Billing
checkoutPortal({ page: '/payer' }) // votre page : {publicUrl}/payer/{jeton}
```

Les détails sont dans le [manuel](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/checkout-portal.mdx).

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

## Tour des fonctionnalités

| Domaine                                                                                                                              | Plugin                             | Ce qu’il fait                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [Catalogue](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/catalog.mdx)                     | `catalog`                          | produits et features (quatre types), publication, page de tarifs                                      |
| [Abonnements](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/subscriptions.mdx)             | `subscriptions`                    | plans versionnés, périodes, renouvellement, changement de prix, offres privées, plan gratuit et essai |
| [Droits et usage](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/entitlements.mdx)          | `entitlements`                     | places, vérification d’un droit, consommation, accords à la main, facturation à l’usage               |
| [Paiements](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/payments.mdx)                    | `payments`                         | paiement manuel (espèces, virement, chèque) et prestataires, validation, vérification                 |
| [Facturation](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/invoicing.mdx)                 | `invoicing`                        | devis, factures, avoirs, remboursements, PDF, envoi par e-mail et relances                            |
| [Paiement par lien](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/checkout-portal.mdx)     | `checkoutPortal`                   | page de paiement sans compte, paiement en plusieurs fois, reçus, composants React                     |
| [Annuaire et marque](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/directory-branding.mdx) | `directory`, `branding`            | qui se cache derrière une référence, à quoi ressemble votre entreprise                                |
| [Notifications](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/notifications.mdx)           | `notifications`                    | messages envoyés une seule fois, par le moteur de votre choix                                         |
| [Workflows](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/workflows.mdx)                   | `workflows`                        | actions enchaînées à des dates précises, arrêtées quand c’est réglé                                   |
| [Webhooks](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/webhooks.mdx)                     | `webhooks`                         | appels entrants vérifiés, envoi de vos événements                                                     |
| [Journal](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/auditor.mdx)                       | `auditor`                          | qui a fait quoi                                                                                       |
| [Référence d’API](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/api-reference.mdx)         | `openapi`, `asyncapi`, `reference` | les documents de vos API et la page qui les affiche                                                   |

Et pour tous les plugins :

- [composer les vôtres](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/composition.mdx) : un contrat, un plugin, des événements ;
- [stocker leurs données](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/data.mdx) avec Drizzle ou Prisma ;
- [planifier des tâches](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/scheduled-tasks.mdx) ;
- [choisir les adresses et brancher Hono, TanStack Start ou Express](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/addresses.mdx).

## Portail d’administration

```ts
import { adminPortal } from '@2nm-studio/better-billing-admin-portal'

// Avec les plugins `directory` et `branding` ; ouvert selon `authorize`.
plugins: [directory(people), branding({ brand }), adminPortal()]
```

Documents PDF : `@2nm-studio/better-billing-invoicing-templates`.

Pour contribuer : [CONTRIBUTING](https://github.com/2nm-studio/better-billing/blob/develop/CONTRIBUTING.md).

## Licence

MIT © 2NM Studio. Le portail d’administration est un paquet à part, sous licence entreprise.
