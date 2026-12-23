---
id: BB-1.11
title: DA-01.1 — Persistance
status: In Progress
assignee: []
created_date: '2026-12-23T01:44:07Z'
updated_date: '2026-12-23T11:50:02Z'
field_updated_at:
  status: '2026-12-23T03:59:09.732Z'
  content: '2026-12-23T11:50:02.510Z'
labels:
  - phase-0
dependencies:
  - BB-1.4
  - BB-1.1
  - BB-1.2
parent_task_id: BB-1
type: feature
ordinal: 12000
workflow_history:
  - at: '2026-12-23T01:44:07Z'
    status: Backlog
  - at: '2026-12-23T03:59:09Z'
    from: Backlog
    status: In Progress
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Le métier ne dépend d'aucun ORM, et le port ne doit pas prendre la forme de Drizzle. Capacité DA-01.1 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Port base étroit, schéma neutre et transaction
- [ ] #2 Aucun type, requête ou SQL d'un ORM dans le cœur ni dans les plugins
- [ ] #3 Chaque opération du port a une réalisation démontrée avec Drizzle et avec Prisma
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Page d'architecture « Base de données » proposée (apps/docs, architecture/database), en attente de validation. Rien n'est codé.

Mahmoud a choisi le modèle Better Auth (description commune, génération, renommages, tables existantes). Page réécrite, en attente de validation.

Page validée. Première tranche codée en TDD : table, ctx.db, ctx.transaction, renommages, adaptateur Drizzle (45 tests). Reste : Prisma (BB-1.23), génération, colonnes ajoutées, bigint/timestamp/json/ref, références, tri.

23/12 : paquets @better-auth retirés sur décision de Mahmoud ; moteur maison (adapters/store.ts + pilotes Drizzle et Prisma). 244 tests sur PostgreSQL. MySQL non exécuté.

23/12 : MySQL 8.4 avec Drizzle : 154 tests (pnpm db:mysql, test:mysql). Prisma sur MySQL non éprouvé.
<!-- SECTION:NOTES:END -->
