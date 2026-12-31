# @2nm-studio/better-billing-admin-portal

Le portail d’administration de [Better Billing](https://github.com/2nm-studio/better-billing). C’est un plugin : votre serveur le sert, avec votre authentification. Vous n’écrivez aucun écran.

## Installer

```sh
pnpm add @2nm-studio/better-billing @2nm-studio/better-billing-admin-portal zod
```

## Brancher

```ts
import { createBilling } from '@2nm-studio/better-billing'
import { branding } from '@2nm-studio/better-billing/branding'
import { directory } from '@2nm-studio/better-billing/directory'
import { adminPortal } from '@2nm-studio/better-billing-admin-portal'

export const billing = createBilling({
  database,
  publicUrl: 'https://app.example',
  plugins: [...yourPlugins, directory(people), branding({ brand }), adminPortal({ title: 'Acme' })],
  authorize: async ({ caller }) => await isStaff(caller.id),
})
```

`directory` et `branding` sont obligatoires. Les autres plugins sont facultatifs : un plugin absent n’a pas d’écran.

## Servir

Confiez à `billing.$handler` toutes les requêtes sous `/api/billing`, avec la personne connectée. Le portail s’ouvre à `/api/billing/admin` ; un simple lien suffit.

```ts
billing.$handler(request, { caller })
```

## Options

| Option              | Effet                                             |
| ------------------- | ------------------------------------------------- |
| `title`, `subtitle` | les libellés en haut du menu ; `false` les retire |
| `modules`           | `{ quotes: false }` retire une section            |
| `relativePath`      | l’adresse sous `basePath` ; `/admin` sinon        |

Sections : `audit`, `calls`, `customers`, `invoices`, `payments`, `products`, `quotes`, `runs`, `subscriptions`.

## Ce qu’on voit et ce qu’on peut faire

Un tableau de bord, puis une liste et des fiches par domaine branché :

| Domaine                    | Ce qu’on fait depuis le portail                                                                                              |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Clients                    | consulter la fiche de chacun et ce qui le concerne                                                                           |
| Factures                   | préparer un brouillon, le modifier ou l’abandonner, émettre, remplacer, annuler, produire le PDF                             |
| Devis                      | préparer, émettre, annuler, abandonner, convertir en facture                                                                 |
| Encaissements et paiements | enregistrer un paiement, un acompte, un remboursement ; confirmer un paiement manuel ; créer ou annuler un lien de règlement |
| Catalogue                  | créer et modifier un produit, ajouter une feature                                                                            |
| Plans et abonnements       | créer, publier, archiver un plan ; abonner, changer de plan, activer une période, arrêter, libérer                           |
| Offres                     | proposer une offre privée, l’accepter, la retirer                                                                            |
| Droits                     | accorder à la main, confirmer une consommation                                                                               |
| Parcours                   | démarrer un parcours, lancer une étape                                                                                       |
| Journal                    | qui a fait quoi                                                                                                              |

Une action n’apparaît que si son plugin est branché et si `authorize` la permet.

| Situation                       | Réponse             |
| ------------------------------- | ------------------- |
| pas d’appelant                  | 401                 |
| `authorize` refuse `admin.open` | 404                 |
| lecture refusée                 | l’écran disparaît   |
| action refusée                  | le bouton disparaît |

Chaque geste repasse par `authorize` et exige l’en-tête `Origin` de votre site (`publicUrl` ou `trustedOrigins`).

## Licence

Ce paquet est sous **[licence entreprise](LICENSE)**, à part du reste de Better Billing. Vous pouvez l’essayer et développer avec. Pour l’utiliser en production, demandez une licence entreprise à [contact@mahmoudjoya.com](mailto:contact@mahmoudjoya.com).

## Limites

- Écrans en français.
- Chaque liste est chargée en entier : au-delà de quelques milliers de lignes, l’ouverture ralentit.
- Les notifications et les webhooks sortants n’ont pas encore d’écran.
- Télécharger une pièce demande `renderers` et `storage` sur `invoicing`.

[Manuel](https://github.com/2nm-studio/better-billing/blob/develop/apps/docs/content/docs/manual/admin-portal.mdx) · © 2NM Studio
