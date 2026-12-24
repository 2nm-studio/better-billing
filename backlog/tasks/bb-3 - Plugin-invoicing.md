---
id: BB-3
title: Plugin invoicing
status: In Progress
assignee: []
created_date: '2026-12-24T01:25:30Z'
updated_date: '2026-12-24T03:09:56Z'
field_updated_at:
  status: '2026-12-24T02:27:54.189Z'
  content: '2026-12-24T03:09:56.827Z'
labels:
  - plugin
dependencies: []
type: feature
ordinal: 29000
workflow_history:
  - at: '2026-12-24T01:25:30Z'
    status: Backlog
  - at: '2026-12-24T02:27:54Z'
    from: Backlog
    status: In Progress
    checked: {ac: [1]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Plugin officiel de facturation. Mené dans sa propre conversation (Sonnet, effort élevé). Le cœur ne change pas sans accord : voir le point d'arrêt d'AGENTS.md.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Page d'architecture FumaDocs validée par Mahmoud
- [ ] #2 Tests écrits d'abord, puis plugin implémenté sur PostgreSQL et MySQL
- [ ] #3 Parcours dans le playground
- [ ] #4 Page vérifiée contre le code et manuel utilisateur écrit
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Page validée le 24/12. TDD : domaine de la facture d'abord.

24/12 : factures, devis, avoirs, notes de débit, receivables, playground et manuel faits (branche feature/plugin-invoicing-2f9d56). Reste : paiements, acomptes, reçus, listSettlements, après le plugin payments.

24/12 : paiements, acomptes, reçus et listSettlements faits avec le contrat payments.
<!-- SECTION:NOTES:END -->
