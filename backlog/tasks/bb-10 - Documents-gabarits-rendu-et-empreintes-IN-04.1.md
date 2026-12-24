---
id: BB-10
title: 'Documents : gabarits, rendu et empreintes (IN-04.1)'
status: Backlog
assignee: []
created_date: '2026-12-24T04:02:50Z'
updated_date: '2026-12-24T05:24:09Z'
field_updated_at:
  content: '2026-12-24T05:24:09.289Z'
labels:
  - invoicing
dependencies: []
ordinal: 34000
workflow_history:
  - at: '2026-12-24T04:02:50Z'
    status: Backlog
  - at: '2026-12-24T05:24:09Z'
    checked: {ac: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Prévu en vague 1, non fait. Gabarit HTML par défaut remplaçable, renderer en emplacement, PDF dans un paquet séparé. Quand un document atteint son état final : empreinte du contenu et empreinte du fichier, version du gabarit.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Page validée par Mahmoud
- [x] #2 Tests d'abord, puis le code
- [x] #3 Parcours playground et manuel
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
24/12 : page architecture/invoicing-documents proposée, à valider. Brouillon cœur créé (fichier en HTTP).

24/12 : page revue avec Mahmoud : PDF seul, stockage en fichiers (emplacement), deux empreintes.

24/12 : avec Mahmoud, deux moteurs : React PDF (JSX) et Typst (.typ) ; plus de HTML.

24/12 : essais hors dépôt React PDF et Typst concluants ; format/valeur ou fichier.

Implémenté le 24/12 : contenu figé par état, contentHash et fileHash, stockage en dossier, getDocument et produceDocument, paquets react-pdf et typst (privés, non publiés), playground, manuel. Vérifié : check, typecheck, tests 555 + 38 + 20, PostgreSQL et MySQL 10/10.
<!-- SECTION:NOTES:END -->
