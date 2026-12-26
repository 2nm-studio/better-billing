---
id: BB-45
title: 'Payments : annuler les tentatives non confirmées après un délai réglable'
status: Backlog
assignee: []
created_date: '2026-12-26T18:12:51Z'
labels: []
dependencies: []
ordinal: 68000
workflow_history:
  - at: '2026-12-26T18:12:51Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Demandé le 2026-12-26. Une tentative sans confirmation est annulée après un délai : 30 min par défaut, réglable par prestataire (le virement manuel, Notch Pay, la banque et la carte n'ont pas les mêmes règles), puis par moyen de paiement plus tard. La session de checkout redevient payable. Risque à traiter en conception : un succès qui arrive après l'annulation est aujourd'hui refusé (failed n'a aucune transition), alors que l'argent est débité ; la tâche de vérification ne relit que les tentatives en cours. Vérifier aussi si Notch Pay permet d'annuler la demande. Documentation d'abord.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Délai par défaut de 30 minutes, réglable par prestataire
- [ ] #2 Une tentative expirée laisse la session payable
- [ ] #3 Un succès tardif n'est jamais perdu
<!-- AC:END -->
