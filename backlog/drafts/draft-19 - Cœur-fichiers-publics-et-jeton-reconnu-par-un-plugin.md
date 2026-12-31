---
id: DRAFT-19
title: 'Cœur : fichiers publics et jeton reconnu par un plugin'
status: Draft
assignee: []
created_date: '2026-12-26T18:54:50Z'
updated_date: '2026-12-26T19:10:24Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : core, checkout, branding, payments. Besoin : servir des logos et la page de paiement sans utilisateur connecté. Limite : le cœur refuse toute demande sans appelant. Proposition : staticFile() déclare un fichier public servi sous le basePath ; un plugin peut reconnaître son jeton et en faire l'appelant ; $registry.publicPaths les liste. Demande l'accord de Mahmoud.
<!-- SECTION:DESCRIPTION:END -->
