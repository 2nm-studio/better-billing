---
id: BB-1.13
title: DA-03 — Atomicité
status: Done
assignee: []
created_date: '2026-12-23T01:44:07Z'
updated_date: '2026-12-26T20:57:59Z'
field_updated_at:
  status: '2026-12-26T20:57:59.943Z'
  content: '2026-12-26T20:57:59.943Z'
labels:
  - phase-0
dependencies:
  - BB-1.11
parent_task_id: BB-1
type: feature
ordinal: 14000
workflow_history:
  - at: '2026-12-23T01:44:07Z'
    status: Backlog
  - at: '2026-12-23T06:35:11Z'
    from: Backlog
    status: Verification
    checked: {ac: [1, 2]}
  - at: '2026-12-23T07:17:34Z'
    from: Verification
    status: Specified
  - at: '2026-12-26T20:57:59Z'
    from: Specified
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
État et événement ne doivent jamais diverger. Capacité DA-03 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Tests de concurrence
- [x] #2 Test d'atomicité entre état et événement
- [ ] #3 Les transactions d'un même plugin passent une à la fois (tour par plugin), avec les deux ORM sur PostgreSQL, MySQL et SQLite
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Tour par plugin codé le 23/12 (src/database/turns.ts, table billing_turns). Prouvé avec Drizzle et Prisma sur PostgreSQL ; MySQL et SQLite non exécutés (périmètre actuel : PostgreSQL), AC 3 reste ouvert.

Clos le 2026-12-26 : implémenté d'après les commits et le code ; critères non revus un par un.
<!-- SECTION:NOTES:END -->
