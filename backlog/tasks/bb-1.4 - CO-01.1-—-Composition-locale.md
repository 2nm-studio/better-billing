---
id: BB-1.4
title: CO-01.1 — Composition locale
status: Done
assignee: []
created_date: '2026-12-23T01:44:06Z'
updated_date: '2026-12-26T20:57:56Z'
field_updated_at:
  status: '2026-12-26T20:57:56.529Z'
  content: '2026-12-26T20:57:56.529Z'
labels:
  - phase-0
dependencies: []
parent_task_id: BB-1
type: feature
ordinal: 5000
workflow_history:
  - at: '2026-12-23T01:44:06Z'
    status: Backlog
  - at: '2026-12-23T02:13:45Z'
    from: Backlog
    status: Shaping
  - at: '2026-12-23T02:38:44Z'
    from: Shaping
    status: Verification
    checked: {ac: [1, 2]}
  - at: '2026-12-26T20:57:56Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Installer et composer un plugin est la base de tout le reste. Capacité CO-01.1 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Un plugin est composé et une capacité typée est appelée sans HTTP
- [x] #2 Chaque fonction est accessible seulement par son plugin
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-23 : page validée, tests puis code (19 tests de composition). Reste : parcours playground, manuel.

Parcours playground de la composition livré (apps/playground, React Router v8 + Vite) avec test e2e tests/playground/composition.e2e.ts (moli-layout). Remettre le plugin retiré : vérifié à la main seulement (le moteur moli 0.0.1 voit comme masqués les éléments ajoutés après chargement). Étape 7 à faire : cohérence docs/code, dont provider décrit comme un plugin alors que le cœur n'accepte qu'un remplissage de slot.

Manuel utilisateur de la composition écrit (apps/docs, manual/composition) ; exemples compilés et exécutés avant rédaction.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
