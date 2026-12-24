---
id: BB-11
title: Plugin notifications (NO-01, NO-02)
status: In Progress
assignee: []
created_date: '2026-12-24T04:02:50Z'
updated_date: '2026-12-24T04:09:16Z'
field_updated_at:
  status: '2026-12-24T04:05:31.689Z'
  content: '2026-12-24T04:09:16.069Z'
labels:
  - notifications
dependencies: []
ordinal: 35000
workflow_history:
  - at: '2026-12-24T04:02:50Z'
    status: Backlog
  - at: '2026-12-24T04:05:31Z'
    from: Backlog
    status: In Progress
  - at: '2026-12-24T04:09:16Z'
    checked: {ac: [1]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Canaux et messages typés déclarés par les plugins métier. Le module ne réagit à rien seul : les autres l'appellent, en dépendance optionnelle. E-mail d'abord, reprise en cas d'échec.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Page validée par Mahmoud
- [ ] #2 Tests d'abord, puis le code
- [ ] #3 Parcours playground et manuel
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
24/12 : page d'architecture proposée (apps/docs, architecture/notifications), en attente de validation. Rien n'est codé. Aucune limite du cœur relevée.

24/12 : page validée par Mahmoud. Suite : tests d'abord, puis le code.
<!-- SECTION:NOTES:END -->
