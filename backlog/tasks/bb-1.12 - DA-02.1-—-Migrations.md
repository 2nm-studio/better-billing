---
id: BB-1.12
title: DA-02.1 — Migrations
status: Done
assignee: []
created_date: '2026-12-23T01:44:07Z'
updated_date: '2026-12-26T20:58:00Z'
field_updated_at:
  content: '2026-12-26T20:58:00.704Z'
  status: '2026-12-26T20:58:00.703Z'
labels:
  - phase-0
dependencies:
  - BB-1.11
  - BB-1.5
parent_task_id: BB-1
type: feature
ordinal: 13000
workflow_history:
  - at: '2026-12-23T01:44:07Z'
    status: Backlog
  - at: '2026-12-23T04:26:34Z'
    checked: {ac: [4]}
  - at: '2026-12-26T20:58:00Z'
    from: Backlog
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Les tables de tous les plugins composés forment un seul schéma, aux noms prévisibles. Capacité DA-02.1 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Les schémas sont composés et les migrations générées
- [ ] #2 Noms aux conventions Laravel avec préfixe billing_ : pluriel, association au singulier par ordre alphabétique, colonnes snake_case
- [ ] #3 Clés étrangères <singulier>_id, références polymorphes <nom>_type et <nom>_id
- [x] #4 Aucun identifiant au-delà de 63 caractères, vérifié par un test
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Noms de plus de 63 caractères refusés à la génération (test). Colonnes en snake_case ; pluriel non calculé ; clés étrangères et références non faites.

Clos le 2026-12-26 : pas de commande generate. L'application déclare les tables dans son schéma (drizzleSchema, prismaSchema) et migre avec son ORM ; la documentation décrit tables et types.
<!-- SECTION:NOTES:END -->
