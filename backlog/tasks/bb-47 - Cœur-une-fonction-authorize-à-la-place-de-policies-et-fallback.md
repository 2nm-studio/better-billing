---
id: BB-47
title: 'Cœur : une fonction authorize à la place de policies et fallback'
status: Shaping
assignee: []
created_date: '2026-12-26T20:58:29Z'
labels: []
dependencies: []
ordinal: 70000
workflow_history:
  - at: '2026-12-26T20:58:29Z'
    status: Shaping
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
