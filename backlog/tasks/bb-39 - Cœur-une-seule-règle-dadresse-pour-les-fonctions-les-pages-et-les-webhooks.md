---
id: BB-39
title: 'Cœur : une seule règle d''adresse pour les fonctions, les pages et les webhooks'
status: Shaping
assignee: []
created_date: '2026-12-26T07:42:48Z'
labels: []
dependencies: []
type: feature
ordinal: 62000
workflow_history:
  - at: '2026-12-26T07:42:48Z'
    status: Shaping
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
- [ ] #4 Les paiements listent les adresses de webhook, toutes ou pour un prestataire
<!-- AC:END -->
