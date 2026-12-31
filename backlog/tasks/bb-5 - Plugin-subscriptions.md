---
id: BB-5
title: Plugin subscriptions
status: Done
assignee: []
created_date: '2026-12-24T02:10:54Z'
updated_date: '2026-12-26T20:57:58Z'
field_updated_at:
  status: '2026-12-26T20:57:58.285Z'
  content: '2026-12-26T20:57:58.285Z'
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
  - at: '2026-12-24T04:29:17Z'
    from: Verification
    status: Shaping
  - at: '2026-12-24T04:42:26Z'
    from: Shaping
    status: Verification
  - at: '2026-12-24T04:42:35Z'
    checked: {ac: [5]}
  - at: '2026-12-26T20:57:58Z'
    from: Verification
    status: Done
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
- [x] #5 Règle « tout part de la confirmation » : page validée, puis tests et code (prorata calculé à la confirmation, échéance ajustée)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implémenté sur la branche feature/plugins-catalog-subscriptions-entitlements (non fusionnée dans develop). Pages : apps/docs, architecture/products-and-access/subscriptions et manual/subscriptions. Parcours : playground, page Abonnements. Suite multi-bases : tests/products-db.

24/12 : règle demandée par Mahmoud écrite dans les pages subscriptions et entitlements, à valider. Code inchangé : prorata figé à la demande ; un supplément de places confirmé après l'échéance ne donne aucun jour (lu dans settleSeats, pas testé).

24/12 : règle « tout part de la confirmation » validée par Mahmoud puis implémentée (tests d'abord, PostgreSQL et MySQL, Drizzle et Prisma), playground et pages à jour.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
