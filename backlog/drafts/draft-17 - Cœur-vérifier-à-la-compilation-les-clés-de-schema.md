---
id: DRAFT-17
title: 'Cœur : vérifier à la compilation les clés de schema'
status: Draft
assignee: []
created_date: '2026-12-26T10:30:07Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Plugins fournis (BB-41). Besoin : une table ou un champ inconnu dans schema doit être une erreur de type. Limite : un plugin ne peut importer que le cœur et les contrats, le type commun devrait donc être exporté par le cœur. Proposition : exporter OwnTables<Schema, Tables> depuis le cœur. Aujourd'hui, le refus a lieu au démarrage (RENAME_UNKNOWN).
<!-- SECTION:DESCRIPTION:END -->
