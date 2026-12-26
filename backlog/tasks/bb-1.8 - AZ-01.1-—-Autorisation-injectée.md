---
id: BB-1.8
title: AZ-01.1 — Autorisation injectée
status: Done
assignee: []
created_date: '2026-12-23T01:44:07Z'
updated_date: '2026-12-26T20:57:56Z'
field_updated_at:
  status: '2026-12-26T20:57:56.781Z'
  content: '2026-12-26T20:57:56.781Z'
labels:
  - phase-0
dependencies:
  - BB-1.4
  - BB-1.3
parent_task_id: BB-1
type: feature
ordinal: 9000
workflow_history:
  - at: '2026-12-23T01:44:07Z'
    status: Backlog
  - at: '2026-12-23T08:07:10Z'
    from: Backlog
    status: Verification
    checked: {ac: [2]}
  - at: '2026-12-26T20:57:56Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
La décision appartient à l'hôte et doit être impossible à oublier. Capacité AZ-01.1 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 La fonction de l'hôte est appelée dans le pipeline pour chaque appel distant
- [x] #2 Refus par défaut, prouvé par un test
- [ ] #3 Conforme à l'étude d'autorisation
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Page d'autorisation proposée le 23/12 : authorize donné à createBilling, refus par défaut.

23/12 : authorize, access, billing.$as et refus par défaut codés et prouvés avec Drizzle et Prisma. Reste : les appels HTTP, qui passeront par $as. Signature des règles : concerns(ctx, input), comme un traitement.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
