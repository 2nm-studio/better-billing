---
id: BB-1.18
title: EV-02.3 — Consumers
status: Backlog
assignee: []
created_date: '2026-12-23T01:44:08Z'
updated_date: '2026-12-23T01:54:32Z'
field_updated_at:
  content: '2026-12-23T01:54:32.164Z'
labels:
  - phase-0
dependencies:
  - BB-1.17
parent_task_id: BB-1
type: feature
ordinal: 19000
workflow_history:
  - at: '2026-12-23T01:44:08Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
La livraison des faits est dans le cœur : les plugins et l'hôte en dépendent pour enchaîner les opérations. Capacité EV-02.3 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Un plugin ou l'hôte consomme un événement validé, sans plugin à installer
- [ ] #2 Curseur durable ; reprise après échec sans sauter d'événement
<!-- AC:END -->
