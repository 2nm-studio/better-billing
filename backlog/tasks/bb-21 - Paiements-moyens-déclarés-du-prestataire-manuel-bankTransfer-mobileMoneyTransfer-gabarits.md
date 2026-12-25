---
id: BB-21
title: >-
  Paiements : moyens déclarés du prestataire manuel (bankTransfer,
  mobileMoneyTransfer, gabarits)
status: Done
assignee: []
created_date: '2026-12-25T03:27:37Z'
updated_date: '2026-12-25T03:35:06Z'
field_updated_at:
  status: '2026-12-25T03:35:06.701Z'
  content: '2026-12-25T03:35:06.701Z'
labels: []
dependencies: []
ordinal: 45000
workflow_history:
  - at: '2026-12-25T03:27:37Z'
    status: In Progress
  - at: '2026-12-25T03:35:06Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
manualProvider accepte methods ; bankTransfer et mobileMoneyTransfer portent catégorie, champs, libellé et consignes remplaçables (format + {{emplacements}}). Page validée : architecture/checkout-portal, « Les moyens du prestataire manuel ».
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Un bouton par moyen déclaré, filtré par devise
- [x] #2 Gabarit remplaçable ; emplacement inconnu ou pays/devise hors norme arrête le démarrage ; HTML échappé
- [x] #3 Sans methods, le bouton Virement actuel reste
<!-- AC:END -->
