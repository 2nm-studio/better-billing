---
id: BB-9
title: 'Cœur : tâches planifiées'
status: Done
assignee: []
created_date: '2026-12-24T04:02:49Z'
updated_date: '2026-12-26T20:57:58Z'
field_updated_at:
  status: '2026-12-26T20:57:58.534Z'
  content: '2026-12-26T20:57:58.534Z'
labels:
  - coeur
dependencies: []
ordinal: 33000
workflow_history:
  - at: '2026-12-24T04:02:49Z'
    status: Backlog
  - at: '2026-12-24T04:51:59Z'
    from: Backlog
    status: Verification
    checked: {ac: [1, 2, 3]}
  - at: '2026-12-26T20:57:58Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Un plugin déclare une tâche périodique ; l'application branche le moteur (cron, file) de son choix. Page architecture/scheduled-tasks à valider avant tout code. Accord de principe de Mahmoud le 24/12.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Page validée par Mahmoud
- [x] #2 Tests d'abord, puis le code
- [x] #3 Manuel écrit
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
24/12 : à la demande de Mahmoud, pas de table de suivi dans le cœur ; coordination et historique au moteur. Page ajustée.

24/12 : page validée, cœur et paquet @2nm-studio/better-billing-croner (croner 11.2.0) codés, playground et manuel. 557/557 tests du cœur avec --maxWorkers=3 ; délais dépassés quand la machine est chargée.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
