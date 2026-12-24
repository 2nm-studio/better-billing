---
id: BB-14
title: 'Plugin checkout : Checkout Portal (session de paiement, facture et reçu)'
status: Done
assignee: []
created_date: '2026-12-24T17:29:09Z'
updated_date: '2026-12-24T18:30:10Z'
field_updated_at:
  status: '2026-12-24T18:30:10.321Z'
  content: '2026-12-24T18:30:10.321Z'
labels:
  - feature
dependencies: []
ordinal: 38000
workflow_history:
  - at: '2026-12-24T17:29:09Z'
    status: Backlog
  - at: '2026-12-24T18:30:10Z'
    from: Backlog
    status: Done
    checked: {ac: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Portail de paiement indépendant : session créée côté serveur, paiement par les prestataires installés, facture et reçu affichés si invoicing est là. Conception : apps/docs/content/docs/architecture/checkout-portal.mdx.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Une page d'architecture validée par Mahmoud
- [x] #2 Le payeur paie et suit son paiement depuis un lien, sans compte
- [x] #3 Facture et reçu affichés quand invoicing est installé
<!-- AC:END -->
