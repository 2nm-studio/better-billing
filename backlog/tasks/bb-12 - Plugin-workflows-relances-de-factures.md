---
id: BB-12
title: 'Plugin workflows : relances de factures'
status: Done
assignee: []
created_date: '2026-12-24T04:53:28Z'
updated_date: '2026-12-26T20:57:58Z'
field_updated_at:
  status: '2026-12-26T20:57:58.660Z'
  content: '2026-12-26T20:57:58.660Z'
labels:
  - plugin-workflows
dependencies: []
ordinal: 36000
workflow_history:
  - at: '2026-12-24T04:53:28Z'
    status: Backlog
  - at: '2026-12-24T05:38:26Z'
    from: Backlog
    status: Verification
    checked: {ac: [1, 2, 3]}
  - at: '2026-12-26T20:57:58Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Parcours datés déclenchés par des événements, arrêtés au paiement. Page architecture/workflows à valider avant tout code. Demandé par Mahmoud le 24/12.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Page validée par Mahmoud
- [x] #2 Tests d'abord, puis le code
- [x] #3 Manuel écrit
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
24/12 : moteur, port WorkflowDriver, playground, manuel ; suite Drizzle/Prisma sur PostgreSQL et MySQL. Reste : invoiceRemindersWorkflow après fusion de notifications.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
