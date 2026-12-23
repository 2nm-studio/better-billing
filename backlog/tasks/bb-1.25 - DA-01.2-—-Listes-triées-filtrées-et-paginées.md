---
id: BB-1.25
title: DA-01.2 — Listes triées, filtrées et paginées
status: Shaping
assignee: []
created_date: '2026-12-23T14:47:22Z'
updated_date: '2026-12-23T16:58:49Z'
field_updated_at:
  content: '2026-12-23T16:58:49.380Z'
labels: []
dependencies: []
parent_task_id: BB-1
type: feature
ordinal: 26000
workflow_history:
  - at: '2026-12-23T14:47:22Z'
    status: Shaping
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Un plugin ne sait aujourd'hui lister que les premières lignes égales à des valeurs. Le catalogue a besoin de chercher, trier et parcourir par pages. Page à valider : apps/docs/content/docs/architecture/read-write.mdx, section « Listes triées, filtrées et paginées ».
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 ctx.db.list accepte where avec opérateurs, sortBy, limit et offset
- [ ] #2 Une même liste rend les mêmes lignes dans le même ordre avec Drizzle et Prisma sur les bases éprouvées
- [ ] #3 Une liste publique borne limit et n'ouvre que les tris et filtres déclarés
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
23/12 : OU demandé par Mahmoud (clé OR, un seul niveau).
<!-- SECTION:NOTES:END -->
