---
id: BB-29
title: 'Admin Portal : spécification, design puis plugin'
status: Shaping
assignee: []
created_date: '2026-12-25T06:00:39Z'
updated_date: '2026-12-27T00:10:14Z'
field_updated_at:
  content: '2026-12-27T00:10:14.242Z'
labels: []
dependencies: []
ordinal: 52000
workflow_history:
  - at: '2026-12-25T06:00:39Z'
    status: Shaping
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Spécification fonctionnelle : design/admin-portal.md. À décider avant le code : montage de l'interface, annuaire des références, marque. Préalable constaté : la facturation (brouillon, émission, annulation, règlement), la création de liens de paiement et les messages des prestataires n'ont pas d'adresse HTTP ; pas de liste des plans ni des offres.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Spécification et annexe déplacées dans design/admin-portal/.

Dossier de travail : design/better-billing-admin-portal/ (spécification dans spec/).

Dossier définitif : design-better-billing-admin-portal/specs/.

27/12 : rendu serveur (React Router, mode data), paquets admin-portal et checkout-portal séparés, webhooks entrants et sortants en V1. Essai de montage fait avec deux basename.
<!-- SECTION:NOTES:END -->
