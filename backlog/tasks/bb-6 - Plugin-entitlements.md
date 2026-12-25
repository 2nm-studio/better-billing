---
id: BB-6
title: Plugin entitlements
status: Verification
assignee: []
created_date: '2026-12-24T02:25:02Z'
updated_date: '2026-12-24T03:48:54Z'
field_updated_at:
  status: '2026-12-24T03:48:54.210Z'
  content: '2026-12-24T03:48:54.210Z'
labels:
  - plugin
dependencies: []
type: feature
ordinal: 32000
workflow_history:
  - at: '2026-12-24T02:25:02Z'
    status: Backlog
  - at: '2026-12-24T03:48:54Z'
    from: Backlog
    status: Verification
    checked: {ac: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Plugin officiel des droits d'un client (attributions, consommation, places). Conçu avec catalog et subscriptions dans la même conversation. Le cœur ne change pas sans accord.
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
Implémenté sur la branche feature/plugins-catalog-subscriptions-entitlements (non fusionnée dans develop). Pages : apps/docs, architecture/products-and-access/entitlements et manual/entitlements. Parcours : playground, page Abonnements. Suite multi-bases : tests/products-db.
<!-- SECTION:NOTES:END -->
