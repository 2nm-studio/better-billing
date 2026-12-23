---
id: BB-1.22
title: EV-03 — Bus
status: Shaping
assignee: []
created_date: '2026-12-23T01:54:32Z'
updated_date: '2026-12-23T07:40:34Z'
field_updated_at:
  status: '2026-12-23T06:38:19.894Z'
  content: '2026-12-23T07:40:34.333Z'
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
  - at: '2026-12-23T06:38:19Z'
    from: Backlog
    status: Shaping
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Déclenchement codé le 23/12 : fin d'une commande qui a publié, advanced.backgroundTasks.handler, billing.$processEvents(). Pas de transport remplaçable : seul l'appelant de $processEvents change.
<!-- SECTION:NOTES:END -->
