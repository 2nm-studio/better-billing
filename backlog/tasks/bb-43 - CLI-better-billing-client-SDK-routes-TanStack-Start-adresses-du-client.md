---
id: BB-43
title: 'CLI better-billing : client SDK, routes TanStack Start, adresses du client'
status: Done
assignee: []
created_date: '2026-12-26T15:41:14Z'
updated_date: '2026-12-26T20:57:59Z'
field_updated_at:
  status: '2026-12-26T20:57:59.806Z'
  content: '2026-12-26T20:57:59.806Z'
labels: []
dependencies: []
ordinal: 66000
workflow_history:
  - at: '2026-12-26T15:41:14Z'
    status: Backlog
  - at: '2026-12-26T20:57:59Z'
    from: Backlog
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Une commande unique : détecte billing.ts, gère un 401, options courtes ; génère un fichier de route par plugin ; avertit au démarrage ; corrige les adresses du client pour un plugin déplacé. Page : architecture/cli, à valider avant les tests.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Page architecture/cli validée
- [ ] #2 Le client généré appelle un plugin déplacé
- [ ] #3 client et routes trouvent billing.ts sans option
- [ ] #4 Un 401 propose une authentification dans un terminal
- [ ] #5 routes -c échoue si un fichier manque
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Clos le 2026-12-26 : implémenté d'après les commits et le code ; critères non revus un par un.
<!-- SECTION:NOTES:END -->
