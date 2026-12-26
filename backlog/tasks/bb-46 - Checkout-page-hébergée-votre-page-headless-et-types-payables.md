---
id: BB-46
title: 'Checkout : page hébergée, votre page, headless et types payables'
status: In Progress
assignee: []
created_date: '2026-12-26T18:30:27Z'
updated_date: '2026-12-26T22:45:27Z'
field_updated_at:
  status: '2026-12-26T22:28:59.011Z'
  content: '2026-12-26T22:45:27.519Z'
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
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Conception à valider avant les tests (apps/docs/content/docs/architecture/checkout.mdx). Lots : payables, createHostedSession et createHeadlessSession ; ajouts au cœur (fichiers publics, jeton reconnu) ; page de Billing ; manuel et playground.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Le montant vient toujours du serveur
- [ ] #2 La page hosted n'est pas bloquée par l'authentification de l'application
- [ ] #3 Checkout ne crée aucune facture
- [ ] #4 Type ou identifiant inconnu : erreur explicite
- [ ] #5 relativePath et basePath déplacent les fonctions et la page
- [ ] #6 Un logo déclaré est servi sans authentification, sans configuration de l'application
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-26 : staticFile, payables, createHostedSession/createHeadlessSession, jeton x-billing-token dans le client SDK. Reste la page de Billing et le retrait de CheckoutPage des exports.
<!-- SECTION:NOTES:END -->
