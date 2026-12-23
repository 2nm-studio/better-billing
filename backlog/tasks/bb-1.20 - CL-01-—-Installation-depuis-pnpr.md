---
id: BB-1.20
title: CL-01 — Installation depuis pnpr
status: Shaping
assignee: []
created_date: '2026-12-23T01:44:08Z'
updated_date: '2026-12-23T21:35:48Z'
field_updated_at:
  status: '2026-12-23T21:35:48.208Z'
  content: '2026-12-23T21:35:48.208Z'
labels:
  - phase-0
dependencies:
  - BB-1.4
parent_task_id: BB-1
type: feature
ordinal: 21000
workflow_history:
  - at: '2026-12-23T01:44:08Z'
    status: Backlog
  - at: '2026-12-23T21:35:48Z'
    from: Backlog
    status: Shaping
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Malea RH Suite doit pouvoir installer des paquets réels. Capacité CL-01 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Chaque plugin est un paquet publiable avec ses exports et dépendances
- [ ] #2 Publication sur pnpr et installation dans un projet consommateur
- [ ] #3 Aucun repli vers npmjs pour les paquets du scope
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-23 : page d'architecture « Les paquets » (apps/docs, architecture/plugin-packages) rédigée, à valider par Mahmoud avant tests et code. Elle couvre aussi BB-1.5 AC2 (contrats importables sans les handlers).
<!-- SECTION:NOTES:END -->
