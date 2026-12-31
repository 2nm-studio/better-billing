---
id: BB-24
title: 'Auditor : journal de toutes les actions des plugins'
status: Done
assignee: []
created_date: '2026-12-25T01:51:53Z'
updated_date: '2026-12-26T20:57:58Z'
field_updated_at:
  status: '2026-12-26T20:57:58.911Z'
  content: '2026-12-26T20:57:58.911Z'
labels: []
dependencies: []
type: feature
ordinal: 44000
workflow_history:
  - at: '2026-12-25T01:51:53Z'
    status: Shaping
  - at: '2026-12-25T03:22:55Z'
    from: Shaping
    status: Verification
  - at: '2026-12-25T03:22:55Z'
    checked: {ac: [1, 2, 3]}
  - at: '2026-12-26T20:57:58Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Plugin auditor : qui a fait quoi, sur quel objet, avec quel résultat, à partir des hooks du cœur (beforeCommit, after). Conception : apps/docs/content/docs/architecture/auditor.mdx. Guide : apps/docs/content/docs/manual/auditor.mdx.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 La conception avec hooks est approuvée par Mahmoud
- [x] #2 Hooks du cœur et plugin auditor codés et testés
- [x] #3 Page playground et guide écrits
- [ ] #4 Code et pages relus par Mahmoud
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
