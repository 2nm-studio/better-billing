---
id: BB-1.26
title: 'DA-01.3 — Types de champs : instant, jour, grand entier, JSON et référence'
status: Done
assignee: []
created_date: '2026-12-23T18:56:29Z'
updated_date: '2026-12-26T20:57:57Z'
field_updated_at:
  status: '2026-12-26T20:57:57.914Z'
  content: '2026-12-26T20:57:57.914Z'
labels: []
dependencies: []
parent_task_id: BB-1
type: feature
ordinal: 27000
workflow_history:
  - at: '2026-12-23T18:56:29Z'
    status: Shaping
  - at: '2026-12-23T19:28:03Z'
    from: Shaping
    status: Verification
    checked: {ac: [1, 2, 3]}
  - at: '2026-12-26T20:57:57Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Les tables ne connaissent que id, string, integer, boolean et enum. Une facture a aussi un client, une échéance, un montant cumulé et des détails. Page à valider : apps/docs/content/docs/architecture/field-types.mdx.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 field.timestamp, date, bigint, json et ref existent et rendent la même ligne avec Drizzle et Prisma sur les bases éprouvées
- [x] #2 Une valeur que le type ne peut pas garder est refusée, jamais arrondie ni décalée en silence
- [x] #3 Les schémas Drizzle et Prisma générés et la vérification au démarrage couvrent ces types
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Codé. Éprouvé : PostgreSQL 17 avec Drizzle et Prisma (338 tests), MySQL 8.4 avec Drizzle (201 tests, 1 à deux ORM non prévu). Non éprouvé : Prisma sur MySQL, SQLite à l'exécution.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
