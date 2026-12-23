---
id: BB-1.26
title: 'DA-01.3 — Types de champs : instant, jour, grand entier, JSON et référence'
status: Shaping
assignee: []
created_date: '2026-12-23T18:56:29Z'
labels: []
dependencies: []
parent_task_id: BB-1
type: feature
ordinal: 27000
workflow_history:
  - at: '2026-12-23T18:56:29Z'
    status: Shaping
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Les tables ne connaissent que id, string, integer, boolean et enum. Une facture a aussi un client, une échéance, un montant cumulé et des détails. Page à valider : apps/docs/content/docs/architecture/field-types.mdx.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 field.timestamp, date, bigint, json et ref existent et rendent la même ligne avec Drizzle et Prisma sur les bases éprouvées
- [ ] #2 Une valeur que le type ne peut pas garder est refusée, jamais arrondie ni décalée en silence
- [ ] #3 Les schémas Drizzle et Prisma générés et la vérification au démarrage couvrent ces types
<!-- AC:END -->
