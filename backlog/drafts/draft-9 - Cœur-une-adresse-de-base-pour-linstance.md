---
id: DRAFT-9
title: 'Cœur : une adresse de base pour l''instance'
status: Draft
assignee: []
created_date: '2026-12-25T00:34:48Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Besoin : createBilling déclare l'adresse publique (souvent une variable d'environnement) et les plugins qui demandent une URL (checkout url, invoicing paymentUrl) la reprennent ; un plugin peut donner la sienne pour la remplacer. Aujourd'hui checkout exige url. Proposition : createBilling({ baseUrl }), lisible par les plugins.
<!-- SECTION:DESCRIPTION:END -->
