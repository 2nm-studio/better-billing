---
id: BB-55
title: 'Abonnements : plusieurs durées avec remise par plan'
status: Done
assignee: []
created_date: '2026-12-28T04:55:18Z'
updated_date: '2026-12-28T06:10:35Z'
field_updated_at:
  status: '2026-12-28T06:10:35.389Z'
labels: []
dependencies: []
ordinal: 78000
workflow_history:
  - at: '2026-12-28T04:55:18Z'
    status: Backlog
  - at: '2026-12-28T05:45:26Z'
    from: Backlog
    status: In Progress
  - at: '2026-12-28T06:10:35Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Un plan vend plusieurs durées (multiples du rythme) avec remise fixe ou en pourcentage, portées par la souscription, les offres, listPlans et le portail. Conception : apps/docs architecture/products-and-access/subscriptions, section Durées et remises.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Mahmoud valide la page de conception
- [ ] #2 Tests écrits d'abord : calcul, souscrire, renouveler, changer, places, offres
- [ ] #3 listPublicPlans et listPlans détaillent le calcul par durée
- [ ] #4 Durées réglables dans le portail d'administration
- [ ] #5 Manuel et migration écrits
<!-- AC:END -->
