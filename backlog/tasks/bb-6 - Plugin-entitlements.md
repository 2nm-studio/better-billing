---
id: BB-6
title: Plugin entitlements
status: Done
assignee: []
created_date: '2026-12-24T02:25:02Z'
updated_date: '2026-12-26T20:57:58Z'
field_updated_at:
  status: '2026-12-26T20:57:58.409Z'
  content: '2026-12-26T20:57:58.409Z'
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
  - at: '2026-12-26T20:57:58Z'
    from: Verification
    status: Done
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

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
