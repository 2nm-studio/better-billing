---
id: BB-1.24
title: 'DA-02.2 — Contraintes : unique, index et liens entre tables'
status: Done
assignee: []
created_date: '2026-12-23T05:52:15Z'
updated_date: '2026-12-26T20:57:57Z'
field_updated_at:
  status: '2026-12-26T20:57:57.660Z'
  content: '2026-12-26T20:57:57.660Z'
labels:
  - phase-0
dependencies: []
parent_task_id: BB-1
type: feature
ordinal: 25000
workflow_history:
  - at: '2026-12-23T05:52:15Z'
    status: Shaping
  - at: '2026-12-23T05:56:45Z'
    from: Shaping
    status: In Progress
  - at: '2026-12-23T06:02:42Z'
    from: In Progress
    status: Verification
    checked: {ac: [1, 2, 3, 4, 5, 6, 7]}
  - at: '2026-12-26T20:57:57Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Les plugins doivent pouvoir interdire les doublons, accélérer une recherche et lier deux tables, avec Drizzle et Prisma. Préalable à l'idempotence des événements (BB-1.13, BB-1.17).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 unique et index sur un champ, indexes sur plusieurs champs, dans les tables, les champs ajoutés par un plugin et ceux de l'application
- [x] #2 isUniqueViolation reconnaît un doublon sans que le plugin connaisse l'ORM
- [x] #3 Les schémas Drizzle et Prisma générés portent les contraintes, et la migration se rejoue sans écart
- [x] #4 Références et index faux refusés au démarrage
- [x] #5 Prouvé avec Drizzle et Prisma sur PostgreSQL
- [x] #6 Mahmoud valide la proposition
- [x] #7 references avec onDelete vers une table du plugin ou d'un plugin requis ; cascade par défaut, restrict écrit sur les liens d'historique
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
