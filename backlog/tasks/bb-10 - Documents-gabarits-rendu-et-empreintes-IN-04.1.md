---
id: BB-10
title: 'Documents : gabarits, rendu et empreintes (IN-04.1)'
status: Backlog
assignee: []
created_date: '2026-12-24T04:02:50Z'
updated_date: '2026-12-24T04:35:27Z'
field_updated_at:
  content: '2026-12-24T04:35:27.851Z'
labels:
  - invoicing
dependencies: []
ordinal: 34000
workflow_history:
  - at: '2026-12-24T04:02:50Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Prévu en vague 1, non fait. Gabarit HTML par défaut remplaçable, renderer en emplacement, PDF dans un paquet séparé. Quand un document atteint son état final : empreinte du contenu et empreinte du fichier, version du gabarit.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Page validée par Mahmoud
- [ ] #2 Tests d'abord, puis le code
- [ ] #3 Parcours playground et manuel
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
24/12 : page architecture/invoicing-documents proposée, à valider. Brouillon cœur créé (fichier en HTTP).

24/12 : page revue avec Mahmoud : PDF seul, stockage en fichiers (emplacement), deux empreintes.

24/12 : avec Mahmoud, deux moteurs : React PDF (JSX) et Typst (.typ) ; plus de HTML.
<!-- SECTION:NOTES:END -->
