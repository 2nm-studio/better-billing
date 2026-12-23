---
id: BB-1.19
title: CO-06 — Kit de test des plugins
status: Backlog
assignee: []
created_date: '2026-12-23T01:44:08Z'
labels:
  - phase-0
dependencies:
  - BB-1.5
  - BB-1.11
parent_task_id: BB-1
type: feature
ordinal: 20000
workflow_history:
  - at: '2026-12-23T01:44:08Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Des sessions parallèles doivent éprouver un plugin seul. Capacité CO-06 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Composer un plugin avec base PGlite, horloge et identifiants fixés
- [ ] #2 Vérifier événements écrits, droits, reprise et frontières d'import
- [ ] #3 Deux plugins témoins et un parcours dans le playground
<!-- AC:END -->
