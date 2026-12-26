---
id: BB-47
title: 'Cœur : une fonction authorize à la place de policies et fallback'
status: In Progress
assignee: []
created_date: '2026-12-26T20:58:29Z'
updated_date: '2026-12-26T21:49:13Z'
field_updated_at:
  status: '2026-12-26T21:49:13.521Z'
  content: '2026-12-26T21:49:13.521Z'
labels: []
dependencies: []
ordinal: 70000
workflow_history:
  - at: '2026-12-26T20:58:29Z'
    status: Shaping
  - at: '2026-12-26T21:49:13Z'
    from: Shaping
    status: In Progress
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Décidé avec Mahmoud le 2026-12-26. Page : apps/docs architecture/authorization, à valider avant les tests. Remplace DRAFT-20 et DRAFT-21.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 La page est validée par Mahmoud
- [ ] #2 authorize reçoit action, caller, input et resource typés par action
- [ ] #3 policies et fallback retirés ; checkoutAuthorize remplace checkoutPolicies
- [ ] #4 recordRefund a une ressource ; can et le playground suivent
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Page validée le 2026-12-26. Le lot comprend billing.$authorize et la reconnaissance du jeton de checkout par le cœur.
<!-- SECTION:NOTES:END -->
