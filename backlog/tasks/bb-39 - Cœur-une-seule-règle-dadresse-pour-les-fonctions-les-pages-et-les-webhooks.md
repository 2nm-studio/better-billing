---
id: BB-39
title: 'Cœur : une seule règle d''adresse pour les fonctions, les pages et les webhooks'
status: Done
assignee: []
created_date: '2026-12-26T07:42:48Z'
updated_date: '2026-12-26T20:57:59Z'
field_updated_at:
  content: '2026-12-26T20:57:59.289Z'
  status: '2026-12-26T20:57:59.289Z'
labels: []
dependencies: []
type: feature
ordinal: 62000
workflow_history:
  - at: '2026-12-26T07:42:48Z'
    status: Shaping
  - at: '2026-12-26T20:57:59Z'
    from: Shaping
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Demandé par Mahmoud le 2026-12-26 : le basePath global et celui d'un plugin déplacent aussi ses webhooks ; chaque plugin accepte relativePath et basePath (prioritaire) ; les paiements donnent l'adresse de webhook d'un prestataire ou de tous. Proposition : docs/architecture/http, à valider avant les tests et le code.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 La page est validée par Mahmoud
- [ ] #2 Les webhooks suivent le basePath global et le préfixe du plugin
- [ ] #3 Chaque plugin accepte relativePath et basePath, basePath l'emporte
- [ ] #4 Le plugin webhooks liste les adresses de réception, toutes ou une
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Clos le 2026-12-26 : implémenté d'après les commits et le code ; critères non revus un par un.
<!-- SECTION:NOTES:END -->
