---
id: BB-1.1
title: Étude — schémas des contrats avec Standard Schema
status: Backlog
assignee: []
created_date: '2026-12-23T01:44:06Z'
updated_date: '2026-12-23T06:35:11Z'
field_updated_at:
  content: '2026-12-23T06:35:11.208Z'
labels:
  - phase-0
dependencies: []
parent_task_id: BB-1
type: spike
ordinal: 2000
workflow_history:
  - at: '2026-12-23T01:44:06Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Retenu : le cœur n'impose aucune bibliothèque et accepte tout schéma conforme à Standard Schema. Reste à vérifier l'export JSON Schema (Standard JSON Schema) et à choisir la bibliothèque des plugins officiels.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Au moins trois bibliothèques éprouvées : validation, types inférés et JSON Schema via les interfaces standard
- [ ] #2 Comportement défini quand un schéma ne sait pas produire de JSON Schema
- [ ] #3 Contrats importables sans les handlers
- [ ] #4 Bibliothèque des plugins officiels choisie et consignée ; Mahmoud valide
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-23 : Mahmoud valide Zod 4 pour les plugins officiels.

Décision du 23/12 : un schéma de contrat suit Standard Schema et Standard JSON Schema ; codé avec l'enregistrement des événements (SCHEMA_UNDOCUMENTABLE).
<!-- SECTION:NOTES:END -->
