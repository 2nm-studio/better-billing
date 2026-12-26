---
id: BB-45
title: 'Payments : expiration des tentatives, déclarée par chaque fournisseur'
status: Backlog
assignee: []
created_date: '2026-12-26T18:12:51Z'
updated_date: '2026-12-26T18:54:50Z'
field_updated_at:
  content: '2026-12-26T18:54:50.095Z'
labels: []
dependencies: []
ordinal: 68000
workflow_history:
  - at: '2026-12-26T18:12:51Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Chaque fournisseur déclare obligatoirement sa durée d'expiration par défaut et son minimum ; l'application peut changer la durée. Billing n'annule rien chez le fournisseur : un succès tardif est enregistré comme payé. Conception : apps/docs/content/docs/architecture/payments/index.mdx.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Délai par défaut de 30 minutes, réglable par prestataire
- [ ] #2 Une tentative expirée laisse la session payable
- [ ] #3 Un succès tardif n'est jamais perdu
<!-- AC:END -->
