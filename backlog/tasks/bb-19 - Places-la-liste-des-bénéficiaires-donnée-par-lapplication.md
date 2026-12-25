---
id: BB-19
title: 'Places : la liste des bénéficiaires donnée par l''application'
status: Backlog
assignee: []
created_date: '2026-12-25T01:30:53Z'
labels:
  - feature
dependencies: []
ordinal: 43000
workflow_history:
  - at: '2026-12-25T01:30:53Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
setBeneficiaries / removeBeneficiaries et leurs formes au singulier, idempotentes ; les places automatiques se remplissent avec la liste. Remplace beneficiariesOf et autoAssignSeat.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Une liste donnée avant ou après le règlement remplit les places automatiques
- [ ] #2 Ajouter deux fois la même personne ne change rien
- [ ] #3 Retirer libère la place, sauf place verrouillée jusqu'au terme
<!-- AC:END -->
