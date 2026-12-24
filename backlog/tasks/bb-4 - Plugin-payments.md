---
id: BB-4
title: Plugin payments
status: Specified
assignee: []
created_date: '2026-12-24T01:25:30Z'
updated_date: '2026-12-24T02:27:52Z'
field_updated_at:
  status: '2026-12-24T02:27:52.889Z'
  content: '2026-12-24T02:27:52.889Z'
labels:
  - plugin
dependencies: []
type: feature
ordinal: 30000
workflow_history:
  - at: '2026-12-24T01:25:30Z'
    status: Backlog
  - at: '2026-12-24T02:27:52Z'
    from: Backlog
    status: Specified
    checked: {ac: [1]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Plugin officiel des paiements : plusieurs prestataires dans leurs propres paquets, monnaies supportées ou non par prestataire. Mené par la conversation principale. Les webhooks des prestataires (DRAFT-1) sont une modification du cœur à valider.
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
Pages architecture/payments validées par Mahmoud le 24/12. Attend l'évolution du cœur (DRAFT-3).
<!-- SECTION:NOTES:END -->
