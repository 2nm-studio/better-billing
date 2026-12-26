---
id: BB-2
title: Plugin catalog
status: Done
assignee: []
created_date: '2026-12-24T01:25:30Z'
updated_date: '2026-12-26T20:57:58Z'
field_updated_at:
  status: '2026-12-26T20:57:58.040Z'
  content: '2026-12-26T20:57:58.040Z'
labels:
  - plugin
dependencies: []
type: feature
ordinal: 28000
workflow_history:
  - at: '2026-12-24T01:25:30Z'
    status: Backlog
  - at: '2026-12-24T03:48:53Z'
    from: Backlog
    status: Verification
    checked: {ac: [1, 2, 3, 4]}
  - at: '2026-12-26T20:57:58Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Premier plugin officiel du catalogue des offres. Mené dans sa propre conversation (Sonnet, effort moyen). Le cœur ne change pas sans accord : voir le point d'arrêt d'AGENTS.md.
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
Implémenté sur la branche feature/plugins-catalog-subscriptions-entitlements (non fusionnée dans develop). Pages : apps/docs, architecture/products-and-access/catalog et manual/catalog. Parcours : playground, page Abonnements. Suite multi-bases : tests/products-db.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
