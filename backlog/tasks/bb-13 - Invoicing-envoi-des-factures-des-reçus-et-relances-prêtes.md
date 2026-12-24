---
id: BB-13
title: 'Invoicing : envoi des factures, des reçus et relances prêtes'
status: Verification
assignee: []
created_date: '2026-12-24T14:59:21Z'
updated_date: '2026-12-24T15:21:42Z'
field_updated_at:
  status: '2026-12-24T15:21:42.203Z'
  content: '2026-12-24T15:21:42.203Z'
labels: []
dependencies: []
ordinal: 37000
workflow_history:
  - at: '2026-12-24T14:59:21Z'
    status: Backlog
  - at: '2026-12-24T15:21:42Z'
    from: Backlog
    status: Verification
    checked: {ac: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Envoyer factures et reçus par notifications (option delivery) et fournir invoiceRemindersWorkflow. Page : architecture/invoicing-delivery.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Page d'architecture validée par Mahmoud
- [x] #2 Tests écrits d'abord
- [x] #3 Playground et manuel
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
24/12 : envoi (option delivery) et invoiceRemindersWorkflow codés ; 624 tests ; playground et manuel. L'envoi avec PDF part de DocumentProduced (voir DRAFT-4).
<!-- SECTION:NOTES:END -->
