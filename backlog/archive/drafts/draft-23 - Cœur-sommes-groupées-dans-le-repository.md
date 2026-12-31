---
id: DRAFT-23
title: 'Cœur : sommes groupées dans le repository'
status: Draft
assignee: []
created_date: '2026-12-27T00:10:14Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : admin portal (chiffres). Besoin : sommes par groupe sans lire les lignes. Limite : DbReader n'a que count, find, list. Proposition : ctx.db.aggregate(table, { where, groupBy, sum }), utilisé par le plugin propriétaire.
<!-- SECTION:DESCRIPTION:END -->
