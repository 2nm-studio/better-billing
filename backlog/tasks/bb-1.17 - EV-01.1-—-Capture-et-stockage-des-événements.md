---
id: BB-1.17
title: EV-01.1 — Capture et stockage des événements
status: Backlog
assignee: []
created_date: '2026-12-23T01:44:08Z'
labels:
  - phase-0
dependencies:
  - BB-1.13
  - BB-1.5
parent_task_id: BB-1
type: feature
ordinal: 18000
workflow_history:
  - at: '2026-12-23T01:44:08Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Le cœur écrit chaque fait avec les données, pour ne jamais le perdre. Capacité EV-01.1 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Données et enveloppe CloudEvents validées avant écriture
- [ ] #2 Fait écrit atomiquement avec l'état, dans un ordre sûr
<!-- AC:END -->
