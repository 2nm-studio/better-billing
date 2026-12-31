---
id: BB-1.19
title: CO-06 — Kit de test des plugins
status: Done
assignee: []
created_date: '2026-12-23T01:44:08Z'
updated_date: '2026-12-26T20:57:57Z'
field_updated_at:
  status: '2026-12-26T20:57:57.282Z'
  content: '2026-12-26T20:57:57.282Z'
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
  - at: '2026-12-24T00:49:47Z'
    from: Backlog
    status: Verification
    checked: {ac: [1, 2, 3]}
  - at: '2026-12-26T20:57:57Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Des sessions parallèles doivent éprouver un plugin seul. Capacité CO-06 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Composer un plugin avec base PGlite, horloge et identifiants fixés
- [x] #2 Vérifier événements écrits, droits, reprise et frontières d'import
- [x] #3 Deux plugins témoins et un parcours dans le playground
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Banc dans packages/better-billing/tests/kit (non publié), horloge advanced.clock et ctx.now(). Droits par billing.$as, reprise par $processEvents, frontières par le test du dépôt.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
