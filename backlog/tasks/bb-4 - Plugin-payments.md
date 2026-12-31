---
id: BB-4
title: Plugin payments
status: Done
assignee: []
created_date: '2026-12-24T01:25:30Z'
updated_date: '2026-12-26T20:57:58Z'
field_updated_at:
  status: '2026-12-26T20:57:58.163Z'
  content: '2026-12-26T20:57:58.163Z'
labels:
  - plugin
dependencies: []
type: feature
ordinal: 30000
workflow_history:
  - at: '2026-12-24T01:25:30Z'
    status: Backlog
  - at: '2026-12-24T02:27:52Z'
    from: Backlog
    status: Specified
    checked: {ac: [1]}
  - at: '2026-12-24T03:05:16Z'
    from: Specified
    status: Verification
    checked: {ac: [3, 4]}
  - at: '2026-12-24T03:08:00Z'
    checked: {ac: [2]}
  - at: '2026-12-26T20:57:58Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Plugin officiel des paiements : plusieurs prestataires dans leurs propres paquets, monnaies supportées ou non par prestataire. Mené par la conversation principale. Les webhooks des prestataires (DRAFT-1) sont une modification du cœur à valider.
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
Pages architecture/payments validées par Mahmoud le 24/12. Attend l'évolution du cœur (DRAFT-3).

24/12 : payments et le règlement manuel codés. PostgreSQL (Drizzle, Prisma) et MySQL avec Prisma prouvés ; Drizzle sur MySQL bloqué par DRAFT-3, critère 2 non coché. Parcours playground et e2e, manuel écrit.

24/12 : Drizzle sur MySQL débloqué (BB-8), critère 2 prouvé.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
