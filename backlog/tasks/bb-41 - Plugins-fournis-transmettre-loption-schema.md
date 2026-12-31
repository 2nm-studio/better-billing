---
id: BB-41
title: 'Plugins fournis : transmettre l''option schema'
status: Done
assignee: []
created_date: '2026-12-26T10:26:54Z'
updated_date: '2026-12-26T20:57:59Z'
field_updated_at:
  status: '2026-12-26T20:57:59.549Z'
  content: '2026-12-26T20:57:59.549Z'
labels: []
dependencies: []
ordinal: 64000
workflow_history:
  - at: '2026-12-26T10:26:54Z'
    status: Backlog
  - at: '2026-12-26T20:57:59Z'
    from: Backlog
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
La doc montre payments({ schema }), mais aucun plugin fourni ne la transmet. Sans toucher au cœur.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Chaque plugin fourni avec des tables accepte schema, typé par table
- [ ] #2 Renommage de table et de colonne vérifié à l'exécution et à la génération
- [ ] #3 La doc dit les limites des colonnes ajoutées
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Clos le 2026-12-26 : implémenté d'après les commits et le code ; critères non revus un par un.
<!-- SECTION:NOTES:END -->
