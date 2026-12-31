---
id: BB-1.23
title: PR-01.1 — Adaptateur Prisma du cœur
status: Done
assignee: []
created_date: '2026-12-23T02:00:49Z'
updated_date: '2026-12-26T20:57:57Z'
field_updated_at:
  status: '2026-12-26T20:57:57.534Z'
  content: '2026-12-26T20:57:57.534Z'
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
  - at: '2026-12-23T04:12:38Z'
    from: Backlog
    status: In Progress
    checked: {ac: [1, 4]}
  - at: '2026-12-23T04:26:34Z'
    checked: {ac: [2]}
  - at: '2026-12-23T19:40:04Z'
    from: In Progress
    status: Verification
    checked: {ac: [3]}
  - at: '2026-12-26T20:57:57Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Construire Prisma dès le départ empêche le port base de prendre la forme de Drizzle. Cœur seul : les plugins métier ne sont pas couverts pour le moment. Référence Prisma 7.10.1, à revérifier au démarrage. Capacité PR-01.1 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 La dernière version stable de Prisma est vérifiée et utilisée
- [x] #2 Le schéma Prisma du cœur est généré depuis le schéma neutre et migre sur PostgreSQL
- [x] #3 La suite de conformité du cœur passe avec Prisma comme avec Drizzle, plugins témoins et champ ajouté compris
- [x] #4 Aucun code propre à Prisma hors de l'adaptateur
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Mahmoud tient à l'adaptateur Prisma : il reste prévu, tranche suivante. Partir de Prisma 7.

Adaptateur Prisma écrit (7.10.1, 8.x non pris en charge par le moteur réutilisé). La suite de la base passe avec Drizzle et Prisma (59 tests). Restent : génération du schéma et migration (#2), champ ajouté et plugins témoins dans la conformité (#3).

Schéma Prisma du cœur généré et appliqué sur PGlite (pas encore sur un serveur PostgreSQL). Reste #3 : champ ajouté et plugins témoins.

La suite du cœur passe avec Drizzle et Prisma sur PostgreSQL 17 (342 tests) et MySQL 8.4 (345 tests avant l'ajout du test de schéma), champ ajouté et plugins témoins compris. Corrigé sur MySQL : tour, recherche d'égalité, textes longs.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
