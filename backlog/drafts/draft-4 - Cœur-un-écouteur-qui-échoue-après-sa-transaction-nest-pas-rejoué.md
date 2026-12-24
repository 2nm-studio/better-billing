---
id: DRAFT-4
title: 'Cœur : un écouteur qui échoue après sa transaction n''est pas rejoué'
status: Draft
assignee: []
created_date: '2026-12-24T15:10:35Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : invoicing (envoi). La transaction d'un écouteur consomme l'événement ; un effet externe qui échoue ensuite est journalisé mais jamais retenté. Contourné proprement ici en déclenchant l'envoi sur DocumentProduced. Proposition à discuter : le documenter en gros, ou avertir (ou refuser) un ctx.use externe après la transaction.
<!-- SECTION:DESCRIPTION:END -->
