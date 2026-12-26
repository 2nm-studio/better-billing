---
id: DRAFT-19
title: 'Cœur : fichiers publics et jeton reconnu par un plugin'
status: Draft
assignee: []
created_date: '2026-12-26T18:54:50Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : checkout, branding, payments. Besoin : servir des logos et la page de paiement sans utilisateur connecté. Limite : le cœur refuse toute demande sans appelant (core/access.ts, admission). Proposition : staticFile() enregistré par le plugin et servi publiquement ; un plugin peut reconnaître son jeton et en faire l'appelant. Demande l'accord de Mahmoud.
<!-- SECTION:DESCRIPTION:END -->
