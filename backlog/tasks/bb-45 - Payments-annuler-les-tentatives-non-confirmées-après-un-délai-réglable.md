---
id: BB-45
title: 'Payments : annuler les tentatives non confirmées après un délai réglable'
status: Backlog
assignee: []
created_date: '2026-12-26T18:12:51Z'
updated_date: '2026-12-26T18:30:27Z'
field_updated_at:
  content: '2026-12-26T18:30:27.115Z'
labels: []
dependencies: []
ordinal: 68000
workflow_history:
  - at: '2026-12-26T18:12:51Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Une tentative sans confirmation expire après un délai : 30 min par défaut, réglable par prestataire, plus tard par moyen de paiement. La session de checkout redevient payable. Billing n'annule rien chez le fournisseur (décidé) : un succès tardif est enregistré comme payé. Aujourd'hui failed n'a aucune transition : il faut un état expired. Conception : apps/docs/content/docs/architecture/checkout.mdx.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Délai par défaut de 30 minutes, réglable par prestataire
- [ ] #2 Une tentative expirée laisse la session payable
- [ ] #3 Un succès tardif n'est jamais perdu
<!-- AC:END -->
