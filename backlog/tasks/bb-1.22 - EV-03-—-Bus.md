---
id: BB-1.22
title: EV-03 — Bus
status: Backlog
assignee: []
created_date: '2026-12-23T01:54:32Z'
labels:
  - phase-0
dependencies:
  - BB-1.18
parent_task_id: BB-1
type: feature
ordinal: 23000
workflow_history:
  - at: '2026-12-23T01:54:32Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Les consumers doivent être réveillés après commit, sans dépendre d'un signal qui peut se perdre. Capacité EV-03 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Les consumers sont notifiés après commit
- [ ] #2 Un signal perdu n'empêche pas la reprise
- [ ] #3 Le transport est un port remplaçable
<!-- AC:END -->
