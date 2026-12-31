---
id: BB-58
title: >-
  Portail admin : choisir et filtrer les clients par identifiant, afficher le
  nom tel quel
status: Done
assignee: []
created_date: '2026-12-28T06:10:00Z'
updated_date: '2026-12-28T06:12:36Z'
field_updated_at:
  status: '2026-12-28T06:12:36.667Z'
  content: '2026-12-28T06:12:36.667Z'
labels: []
dependencies: []
ordinal: 80000
workflow_history:
  - at: '2026-12-28T06:10:00Z'
    status: Backlog
  - at: '2026-12-28T06:12:36Z'
    from: Backlog
    status: Done
    checked: {ac: [1]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Le portail identifie un client par son nom entre l'écran et le serveur, ce qui oblige à ajouter un suffixe aux homonymes. Choisir et filtrer par référence (type, id) ; le nom n'est que de l'affichage ; le sélecteur montre l'e-mail ou l'identifiant en seconde ligne.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Deux organisations de même nom s'affichent sans suffixe
- [ ] #2 La fiche de l'une ne montre rien de l'autre
<!-- AC:END -->
