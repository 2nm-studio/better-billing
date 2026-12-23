---
id: BB-1.16
title: DA-05.1 — Champs sur la table d'un autre plugin
status: Backlog
assignee: []
created_date: '2026-12-23T01:44:08Z'
updated_date: '2026-12-23T02:11:35Z'
field_updated_at:
  content: '2026-12-23T02:11:35.779Z'
labels:
  - phase-0
dependencies:
  - BB-1.12
  - BB-1.14
  - BB-1.2
parent_task_id: BB-1
type: feature
ordinal: 17000
workflow_history:
  - at: '2026-12-23T01:44:08Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Un plugin doit pouvoir compléter un objet qu'il ne possède pas. Capacité DA-05 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Champs préfixés ajoutés à une table déclarée extensible
- [ ] #2 Lecture des colonnes visibles, écriture de ses seules colonnes
- [ ] #3 Conflit refusé au démarrage
- [ ] #4 Conforme à l'étude sur les champs ajoutés
- [ ] #5 L'application hôte ajoute ses champs à toute table de la bibliothèque
<!-- AC:END -->
