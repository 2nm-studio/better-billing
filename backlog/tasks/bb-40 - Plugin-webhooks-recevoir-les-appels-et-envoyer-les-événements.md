---
id: BB-40
title: 'Plugin webhooks : recevoir les appels et envoyer les événements'
status: Specified
assignee: []
created_date: '2026-12-26T09:03:32Z'
labels: []
dependencies: []
type: feature
ordinal: 63000
workflow_history:
  - at: '2026-12-26T09:03:32Z'
    status: Specified
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Décidé avec Mahmoud le 2026-12-26. Page : apps/docs architecture/webhooks, à valider avant les tests. Dépend de BB-39 (adresses). Plugin facultatif ; points de réception fournis par les paquets (notchPayWebhook) ; destinations et événements choisis à l'exécution ; secret donné par l'application ; pas de multi-tenant.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 La page est validée par Mahmoud
- [ ] #2 Un appel est enregistré, vérifié, dédoublonné puis traité, avec reprises
- [ ] #3 Une destination reçoit, signés, les événements qu'elle a choisis, avec reprises
- [ ] #4 payments perd sa réception et exporte events ; Notch Pay exporte notchPayWebhook
- [ ] #5 Parcours dans le playground et manuel
<!-- AC:END -->
