---
id: BB-46
title: 'Checkout : page hébergée, votre page, headless et types payables'
status: Backlog
assignee: []
created_date: '2026-12-26T18:30:27Z'
updated_date: '2026-12-26T18:54:50Z'
field_updated_at:
  content: '2026-12-26T18:54:50.224Z'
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
