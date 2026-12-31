---
id: BB-46
title: 'Checkout : page hébergée, votre page, headless et types payables'
status: Verification
assignee: []
created_date: '2026-12-26T18:30:27Z'
updated_date: '2026-12-26T23:57:30Z'
field_updated_at:
  status: '2026-12-26T23:18:01.465Z'
  content: '2026-12-26T23:57:30.035Z'
labels: []
dependencies: []
documentation:
  - apps/docs/content/docs/architecture/checkout.mdx
type: feature
ordinal: 69000
workflow_history:
  - at: '2026-12-26T18:30:27Z'
    status: Backlog
  - at: '2026-12-26T22:28:59Z'
    from: Backlog
    status: In Progress
  - at: '2026-12-26T23:18:01Z'
    from: In Progress
    status: Verification
    checked: {ac: [1, 2, 3, 4, 5, 6]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Conception à valider avant les tests (apps/docs/content/docs/architecture/checkout.mdx). Lots : payables, createHostedSession et createHeadlessSession ; ajouts au cœur (fichiers publics, jeton reconnu) ; page de Billing ; manuel et playground.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Le montant vient toujours du serveur
- [x] #2 La page hosted n'est pas bloquée par l'authentification de l'application
- [x] #3 Checkout ne crée aucune facture
- [x] #4 Type ou identifiant inconnu : erreur explicite
- [x] #5 relativePath et basePath déplacent les fonctions et la page
- [x] #6 Un logo déclaré est servi sans authentification, sans configuration de l'application
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-26 : staticFile, payables, createHostedSession/createHeadlessSession, jeton x-billing-token dans le client SDK. Reste la page de Billing et le retrait de CheckoutPage des exports.

2026-12-27 : page de Billing (React et React Router, compilée) servie sous l'adresse du plugin ; export checkout/react retiré. Vue dans le navigateur : paiement manuel, attente, lien inconnu. Pas de démo headless dans le playground.

Essayé dans le playground le 27/12 : démo headless par le SDK client et expiration d'une tentative (e2e 7/7).
<!-- SECTION:NOTES:END -->
