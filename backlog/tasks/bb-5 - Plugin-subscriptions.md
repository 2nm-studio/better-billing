---
id: BB-5
title: Plugin subscriptions
status: Verification
assignee: []
created_date: '2026-12-24T02:10:54Z'
updated_date: '2026-12-24T03:48:54Z'
field_updated_at:
  status: '2026-12-24T03:48:54.075Z'
  content: '2026-12-24T03:48:54.075Z'
labels:
  - plugin
dependencies: []
type: feature
ordinal: 31000
workflow_history:
  - at: '2026-12-24T02:10:54Z'
    status: Backlog
  - at: '2026-12-24T03:48:54Z'
    from: Backlog
    status: Verification
    checked: {ac: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Plugin officiel des abonnements (offres privées, souscriptions, périodes, renouvellement). Conçu avec catalog dans la même conversation. La place du plan (catalog ou subscriptions) est à trancher par Mahmoud. Le cœur ne change pas sans accord.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Page d'architecture FumaDocs validée par Mahmoud
- [x] #2 Tests écrits d'abord, puis plugin implémenté sur PostgreSQL et MySQL
- [x] #3 Parcours dans le playground
- [x] #4 Page vérifiée contre le code et manuel utilisateur écrit
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implémenté sur la branche feature/plugins-catalog-subscriptions-entitlements (non fusionnée dans develop). Pages : apps/docs, architecture/products-and-access/subscriptions et manual/subscriptions. Parcours : playground, page Abonnements. Suite multi-bases : tests/products-db.
<!-- SECTION:NOTES:END -->
