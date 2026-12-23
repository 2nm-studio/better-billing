---
id: BB-1.23
title: PR-01.1 — Adaptateur Prisma du cœur
status: Backlog
assignee: []
created_date: '2026-12-23T02:00:49Z'
labels:
  - phase-0
dependencies:
  - BB-1.11
  - BB-1.12
parent_task_id: BB-1
type: feature
ordinal: 24000
workflow_history:
  - at: '2026-12-23T02:00:49Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Construire Prisma dès le départ empêche le port base de prendre la forme de Drizzle. Cœur seul : les plugins métier ne sont pas couverts pour le moment. Référence Prisma 7.10.1, à revérifier au démarrage. Capacité PR-01.1 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 La dernière version stable de Prisma est vérifiée et utilisée
- [ ] #2 Le schéma Prisma du cœur est généré depuis le schéma neutre et migre sur PostgreSQL
- [ ] #3 La suite de conformité du cœur passe avec Prisma comme avec Drizzle, plugins témoins et champ ajouté compris
- [ ] #4 Aucun code propre à Prisma hors de l'adaptateur
<!-- AC:END -->
