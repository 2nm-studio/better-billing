---
id: BB-45
title: 'Payments : expiration des tentatives, déclarée par chaque fournisseur'
status: Verification
assignee: []
created_date: '2026-12-26T18:12:51Z'
updated_date: '2026-12-26T23:57:29Z'
field_updated_at:
  status: '2026-12-26T21:02:08.255Z'
  content: '2026-12-26T23:57:29.895Z'
labels: []
dependencies: []
ordinal: 68000
workflow_history:
  - at: '2026-12-26T18:12:51Z'
    status: Backlog
  - at: '2026-12-26T21:02:08Z'
    from: Backlog
    status: Verification
    checked: {ac: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Chaque fournisseur déclare obligatoirement sa durée d'expiration par défaut et son minimum ; l'application peut changer la durée. Billing n'annule rien chez le fournisseur : un succès tardif est enregistré comme payé. Conception : apps/docs/content/docs/architecture/payments/index.mdx.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Délai par défaut de 30 minutes, réglable par prestataire
- [x] #2 Une tentative expirée laisse la session payable
- [x] #3 Un succès tardif n'est jamais perdu
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implémenté le 2026-12-26, tests tests/payments-expiry.test.ts. Événement ajouté : billing.payment.attempt_expired. Les statuts des tentatives ont une valeur de plus (expired) : migration du schéma à faire côté application. Reste : playground.

Essayé dans le playground le 27/12 : démo headless par le SDK client et expiration d'une tentative (e2e 7/7).
<!-- SECTION:NOTES:END -->
