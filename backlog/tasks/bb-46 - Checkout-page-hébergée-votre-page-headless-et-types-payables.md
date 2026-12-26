---
id: BB-46
title: 'Checkout : page hébergée, votre page, headless et types payables'
status: Backlog
assignee: []
created_date: '2026-12-26T18:30:27Z'
labels: []
dependencies: []
documentation:
  - apps/docs/content/docs/architecture/checkout.mdx
type: feature
ordinal: 69000
workflow_history:
  - at: '2026-12-26T18:30:27Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Conception à valider avant les tests. Lots : payables et createSession en HTTP ; fichiers publics servis par Billing (ajout au cœur) ; page hosted et jeton reconnu par Billing ; manuel et playground.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Le montant vient toujours du serveur
- [ ] #2 La page hosted n'est pas bloquée par l'authentification de l'application
- [ ] #3 Une cible ne produit jamais deux factures
<!-- AC:END -->
