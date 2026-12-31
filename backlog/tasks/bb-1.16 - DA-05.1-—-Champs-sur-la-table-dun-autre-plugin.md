---
id: BB-1.16
title: DA-05.1 — Champs sur la table d'un autre plugin
status: In Progress
assignee: []
created_date: '2026-12-23T01:44:08Z'
updated_date: '2026-12-23T05:34:08Z'
field_updated_at:
  status: '2026-12-23T05:34:08.849Z'
  content: '2026-12-23T05:34:08.987Z'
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
  - at: '2026-12-23T05:34:08Z'
    from: Backlog
    status: In Progress
  - at: '2026-12-23T05:34:08Z'
    checked: {ac: [1, 2, 3, 4, 5, 6]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Un plugin doit pouvoir compléter un objet qu'il ne possède pas. Capacité DA-05 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Un plugin ajoute des champs à la table d'un plugin qu'il requiert, sans préfixe ni déclaration d'extensibilité
- [x] #2 Le plugin lit et écrit ses seuls champs ; il ne crée ni ne supprime la ligne
- [x] #3 Un conflit de nom ou de colonne est refusé au démarrage
- [x] #4 L'application hôte ajoute ses champs (additionalFields) à toute table de la bibliothèque, typés
- [x] #5 Les champs ajoutés sont écrits avec la ligne (writes) et rendus dans les réponses (returns)
- [x] #6 Prouvé avec Drizzle et Prisma, sur PostgreSQL
<!-- AC:END -->
