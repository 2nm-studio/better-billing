---
id: BB-7
title: 'Cœur : fonctions d''un prestataire sous payments'
status: Verification
assignee: []
created_date: '2026-12-24T01:27:42Z'
updated_date: '2026-12-24T02:48:14Z'
field_updated_at:
  status: '2026-12-24T02:48:14.475Z'
  content: '2026-12-24T02:48:14.475Z'
labels:
  - idee-coeur
dependencies: []
workflow_history:
  - at: '2026-12-24T02:48:14Z'
    status: Backlog
  - at: '2026-12-24T02:48:14Z'
    from: Backlog
    status: Verification
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : payments. Besoin : billing.payments.<instance>.declare / record / confirm / reject, plus tard handleWebhook, avec schémas, accès et HTTP. Limite : un prestataire ne peut que remplir un emplacement, jamais visible sur billing, sans contexte du propriétaire. Proposition : l'emplacement laisse le prestataire déclarer ses commandes et requêtes, exposées sous le propriétaire, avec les opérations que celui-ci lui prête. Voir architecture/payments.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Page validée le 24/12 ; codé, tests packages/better-billing/tests/providers.test.ts (PGlite). Reste : parcours playground avec payments (BB-4), manuel.
<!-- SECTION:NOTES:END -->
