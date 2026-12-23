---
id: BB-1.14
title: DA-04 — Support d'adaptateur par plugin
status: Backlog
assignee: []
created_date: '2026-12-23T01:44:07Z'
labels:
  - phase-0
dependencies:
  - BB-1.11
  - BB-1.5
parent_task_id: BB-1
type: feature
ordinal: 15000
workflow_history:
  - at: '2026-12-23T01:44:07Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Un plugin ne doit pas démarrer sur un adaptateur qu'il ne supporte pas. Capacité DA-04 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Chaque plugin fournit son schéma pour les adaptateurs supportés
- [ ] #2 Refus explicite au démarrage sinon
<!-- AC:END -->
