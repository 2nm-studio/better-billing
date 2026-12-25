# Changements

## Non publié

- **Rupture :** `authorize` et `concerns` sont remplacés par `policies`, `fallback` et `resource` ; `isOwnSession` par `checkoutPolicies()`.
- Pastille `badge` pour distinguer deux comptes d'un même prestataire sur la page de paiement.

## 0.1.0

- Prestataire Notch Pay (Orange Money, MTN MoMo), tâche de vérification et webhooks.
- SDK client typé et commande `better-billing-client`.
- Plugin `auditor`.
- Page de paiement refaite ; marque et couleurs déclarées dans `checkout()`.
- Nouvelles tables : `billing_webhooks` et celles de l'audit ; régénérez votre schéma.
