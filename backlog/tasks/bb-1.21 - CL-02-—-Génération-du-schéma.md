---
id: BB-1.21
title: CL-02 — Génération du schéma
status: Backlog
assignee: []
created_date: '2026-12-23T01:44:08Z'
updated_date: '2026-12-26T21:09:19Z'
field_updated_at:
  status: '2026-12-26T21:09:19.158Z'
  content: '2026-12-26T21:09:19.158Z'
labels:
  - phase-0
dependencies:
  - BB-1.20
  - BB-1.12
parent_task_id: BB-1
priority: low
type: feature
ordinal: 22000
workflow_history:
  - at: '2026-12-23T01:44:08Z'
    status: Backlog
  - at: '2026-12-26T20:58:00Z'
    from: Backlog
    status: Done
  - at: '2026-12-26T21:09:19Z'
    from: Done
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
L'intégrateur obtient le schéma de son ORM sans l'écrire, puis le migre avec son ORM : la bibliothèque ne lance aucune migration. Capacité CL-02 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 La commande better-billing generate écrit le schéma de l'ORM choisi
- [ ] #2 La bibliothèque n'applique jamais de migration
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Avec Drizzle et Prisma la bibliothèque ne lance pas de migration : cette commande est une génération de schéma. Titre et critère à revoir après validation de la page Base de données.

Proposition écrite dans la page base de données (section Génération du schéma), en attente de validation : fonctions drizzleSchema/prismaSchema d'abord, commande à la publication. Titre et critères à revoir après validation.

Fonctions drizzleSchema et prismaSchema écrites et testées. Reste la commande, à la publication. Critères revus : l'ancien demandait que la CLI applique la migration, contraire à la page validée.

Clos le 2026-12-26 : pas de commande generate. L'application déclare les tables dans son schéma (drizzleSchema, prismaSchema) et migre avec son ORM ; la documentation décrit tables et types.

2026-12-26 : reste ouvert, non prioritaire : la commande n'est pas nécessaire aujourd'hui.
<!-- SECTION:NOTES:END -->
