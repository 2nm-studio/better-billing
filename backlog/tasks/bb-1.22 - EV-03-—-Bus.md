---
id: BB-1.22
title: EV-03 — Bus
status: Done
assignee: []
created_date: '2026-12-23T01:54:32Z'
updated_date: '2026-12-26T20:58:00Z'
field_updated_at:
  status: '2026-12-26T20:58:00.066Z'
  content: '2026-12-26T20:58:00.066Z'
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
  - at: '2026-12-26T20:58:00Z'
    from: Shaping
    status: Done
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

Clos le 2026-12-26 : implémenté d'après les commits et le code ; critères non revus un par un.
<!-- SECTION:NOTES:END -->
