---
id: BB-20
title: 'Dépassements : beyond, record et montant dû dans les abonnements'
status: Done
assignee: []
created_date: '2026-12-25T01:49:39Z'
updated_date: '2026-12-25T02:00:21Z'
field_updated_at:
  status: '2026-12-25T02:00:21.231Z'
  content: '2026-12-25T02:00:21.231Z'
labels:
  - feature
dependencies: []
ordinal: 44000
workflow_history:
  - at: '2026-12-25T01:49:39Z'
    status: Backlog
  - at: '2026-12-25T02:00:21Z'
    from: Backlog
    status: Done
    checked: {ac: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Prix de dépassement sur un inclus consommable, record qui note toujours, frais réclamés au renouvellement, à la résiliation ou à la demande (claimOverage), réglés comme une période.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Sans beyond, consume refuse au quota ; avec beyond il accepte
- [x] #2 record note toujours
- [x] #3 Les dépassements deviennent une fois, et une seule, un montant dû
<!-- AC:END -->
