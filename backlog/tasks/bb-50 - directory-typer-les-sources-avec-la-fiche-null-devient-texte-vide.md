---
id: BB-50
title: 'directory : typer les sources avec la fiche, null devient texte vide'
status: Shaping
assignee: []
created_date: '2026-12-27T15:48:09Z'
labels: []
dependencies: []
type: bug
ordinal: 73000
workflow_history:
  - at: '2026-12-27T15:48:09Z'
    status: Shaping
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
get/getMany/search sont typés Record<string, unknown> : une interface est refusée et un champ mal typé passe à la compilation. Une colonne null fait échouer la lecture. Décision (27/12) : typer avec la fiche (ProfileInput), remplacer null par le texte vide.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Une interface avec des colonnes en plus est acceptée; un champ mal typé est refusé à la compilation
- [ ] #2 Une colonne null est lue comme un texte vide
<!-- AC:END -->
