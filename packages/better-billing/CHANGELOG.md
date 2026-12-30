# Changements

## Non publié

- Portail admin : fiche produit en une liste, mots courants avec exemples (Oui ou non, Maximum en même temps, Quota qui se dépense, Réglage). Corrigé : créer un produit avec des fonctionnalités menait à « Introuvable ».
- Portail admin : un accès refusé affiche une page au lieu de JSON ; option `backUrl` (« Retour à l’application », `/` par défaut). Une page de plugin peut déclarer `refused`.
- Moyens de paiement : `payments.listMethods` rend tout ce que les prestataires proposent ; un écran du portail l’affiche. Un prestataire déclare ses moyens avec `checkout.methods()`.
- Liens de paiement : `checkout.renewSession` remplace le lien d’une session ; au portail, « Nouveau lien », et « Annuler » devient « Annuler le lien ».
- Portail d’administration : « Saisir une consommation » a le style des autres actions de la fiche.
- Page de paiement : un document pas encore produit donnait un fichier illisible ; la page propose désormais de le régénérer.
- Page de paiement et portail d’administration : le téléchargement d’un document de plus de 2 Mo échouait (« erreur réseau »).
- Page de paiement : un montant imposé s’affiche dans un cadre, sans champ de saisie.
- Page de paiement : « Vérification en cours » affichait 0 FCFA quand le paiement venait d’un autre lien.

## 0.10.1

- Page de paiement : « Retour » sous le bouton d’action, téléchargement et régénération en boutons à icône, numéro de facture dans l’en-tête et dans le titre de l’onglet.
- README : la page de paiement fournie ou la vôtre.

## 0.10.0

- Portail admin : écrans webhooks (adresses de réception, appels reçus, destinations, envois). « Messages prestataires » devient « Appels reçus ».
- Portail admin : la fiche d’un abonnement montre ce qu’il donne avec l’utilisé, ses places et ses consommations.
- **Changement cassant.** Droits : `beneficiary` est obligatoire sur `check`, `list`, `listConsumptions`, `consume`, `record` et `reserve`. Le client qui agit pour lui-même se nomme aux deux places.
- Droits : `subscriptionId` limite ces appels à un abonnement ; `listSeatPools` et `listConsumptions` le rendent. Une capacité donnée au client entier a un compteur par abonnement.
- Catalogue : `updateFeature` modifie le nom et l’unité d’une fonctionnalité ; le portail le propose sur la fiche produit.

**Migration** : passez `beneficiary` à ces six appels (le client lui-même quand personne n’agit). Aucune table à changer ; les comptes déjà pris restent dans le total.

## 0.9.1

- Portail : la fiche d’un plan et celle d’un produit affichent le nom des fonctionnalités, saisissable à la création.

## 0.9.0

- Abonnements : une version de plan vend plusieurs **durées**, chacune avec sa remise (montant ou pourcentage).
- Abonnements : une durée peut se régler en **plusieurs échéances** (`installments`), avec `scheduleChange`, `endCommitment` et l’événement `SubscriptionInstallmentOverdue`.
- Portail : saisie et choix des durées et des échéances ; publier une version qui migre au renouvellement fonctionne.

**Migration** : régénérez le schéma (une table `billing_plan_version_durations`, des colonnes facultatives sur `billing_subscriptions`, `billing_periods` et `billing_grant_values`) puis appliquez la migration. Aucune donnée à reprendre : un plan sans durée se vend comme avant.

## 0.8.1

- Publication directe depuis un poste, sans changement de code.

## 0.8.0

- Chaque paquet publié a son README complet, affiché sur sa page npm.
- Le manuel se télécharge en PDF et en EPUB (`manual/`).

- `directory` : les sources sont typées avec la fiche (une `interface` est acceptée) ; une colonne `null` est lue comme un texte vide.
- **Rupture :** `checkout()` devient `checkoutPortal()`, et l’import `@2nm-studio/better-billing/checkout` devient `.../checkout-portal`. Les fonctions `billing.checkout.*`, l’adresse et la table ne changent pas.

## 0.7.0

- **Licence :** le portail d’administration passe sous licence entreprise (production sur demande).

- Gabarits des documents : paquet `@2nm-studio/better-billing-invoicing-templates`, quatre thèmes (`aurora`, `orion`, `citrine`, `onyx`).
- **Rupture :** `better-billing-react-pdf` est remplacé par `invoicing-templates/react-pdf` ; `reactPdfRenderer()` devient `reactRenderer()`.
- **Rupture :** un gabarit porte un `name` au lieu d’une `version` ; la colonne `templateVersion` devient `templateName`. Regénérez votre schéma et renommez la colonne.
- `invoicing.templates` accepte un thème importé ou votre fichier.
- **À installer vous-même :** `zod` est une dépendance paire.
- Portail d’administration : « Sessions Checkout », détails de la facture et échéances supprimables une à une.

## 0.6.0

- Listes pour l'administration : `invoicing.listAdjustments`, `subscriptions.listPlans` et `listOffers`, `checkout.listSessions`.
- **À ouvrir dans `authorize`** pour l'équipe : `checkout.list`, `checkout.cancel`, `workflows.read`, `workflows.manage`.
- Portail d'administration : paquet `@2nm-studio/better-billing-admin-portal`.
- PDF : `@2nm-studio/better-billing-react-pdf` est publié.

- **Rupture :** `checkout({ url })` devient `checkout({ page: '/paiement' })` : l'adresse part du `publicUrl` de `createBilling` ; `checkout({ publicUrl })` pour un autre domaine.
- **Rupture :** `createBillingClient({ baseUrl })` devient `createBillingClient({ publicUrl })`.
- **Rupture :** la commande `better-billing-client` devient `better-billing client` ; `better-billing routes` écrit les fichiers de routes de TanStack Start.
- **Rupture :** le client prend le domaine seul, sans `/api/billing` : le fichier généré porte l'adresse entière. Régénérez-le. Un plugin déplacé par `basePath` ou `relativePath` était mal appelé.
- Au démarrage, un avertissement liste les préfixes à servir quand un plugin quitte l'adresse principale ; `$registry.prefixes` les donne par plugin.

- Factures : remboursements avec pièce de caisse (`recordRefund`), `releaseMoney` pour annuler ou remplacer une facture payée, PDF de l'avoir et de la note de débit.
- Annuaire : fiche commune (`firstName`/`lastName`, `name`/`legalForm`, `emails`, `phones`, `address`). **Rupture** : `email`, `phone` et l'adresse en texte disparaissent.
- Factures : `required`, les champs exigés ; refus `RECIPIENT_DETAILS_INCOMPLETE`.
- Notifications : `to` accepte une référence ; relances d'essai par l'annuaire (`directoryTrialRemindersWorkflow`).
- Factures : `variables` peut être une fonction, pour écrire « Comment payer » selon les moyens disponibles.
- Page de paiement : la pastille d'un moyen de paiement (« Démo ») s'affichait comme un grand cercle.

- `subscriptions` : essai gratuit, plan de repli, résiliation avec destination, plan par défaut, changement de plan à l'échéance, tâche `subscriptions.endTerms` et `trialRemindersWorkflow`. Nouvelles tables et colonnes : régénérez votre schéma.
- `catalog` : un nom par langue pour les fonctionnalités, avec `fallbackLocale`.

- `$registry.webhooks` : les adresses reçues, listées dans le document OpenAPI sous « Webhooks ».

- **Rupture :** Notch Pay quitte le paquet principal pour `@2nm-studio/better-billing-notchpay`.

- **Rupture :** l'option `recipient` de `invoicing()` est remplacée par le plugin `directory`.
- **Rupture :** l'option `brand` de `checkout()` est remplacée par le plugin `branding`.
- `basePath` sur chaque plugin, `$registry.mounts`, pages à chemin libre, `billing.$as(x).can`.
- `@2nm-studio/better-billing/node` : Express et serveurs HTTP de Node.
- `auditor({ publish })` : événement `AuditRecorded`, avec les tables d'événements.

## 0.5.0

- **Rupture :** `authorize` et `concerns` sont remplacés par `policies`, `fallback` et `resource` ; `isOwnSession` par `checkoutPolicies()`.
- Pastille `badge` pour distinguer deux comptes d'un même prestataire sur la page de paiement.

## 0.1.0

- Prestataire Notch Pay (Orange Money, MTN MoMo), tâche de vérification et webhooks.
- SDK client typé et commande `better-billing-client`.
- Plugin `auditor`.
- Page de paiement refaite ; marque et couleurs déclarées dans `checkout()`.
- Nouvelles tables : `billing_webhooks` et celles de l'audit ; régénérez votre schéma.
