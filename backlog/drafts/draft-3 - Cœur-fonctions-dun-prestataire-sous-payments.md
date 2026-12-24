---
id: DRAFT-3
title: 'Cœur : fonctions d''un prestataire sous payments'
status: Draft
assignee: []
created_date: '2026-12-24T01:27:42Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : payments. Besoin : billing.payments.<instance>.declare / record / confirm / reject, plus tard handleWebhook, avec schémas, accès et HTTP. Limite : un prestataire ne peut que remplir un emplacement, jamais visible sur billing, sans contexte du propriétaire. Proposition : l'emplacement laisse le prestataire déclarer ses commandes et requêtes, exposées sous le propriétaire, avec les opérations que celui-ci lui prête. Voir architecture/payments.
<!-- SECTION:DESCRIPTION:END -->
