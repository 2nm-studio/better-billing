---
id: BB-1.20
title: CL-01 — Installation depuis pnpr
status: Done
assignee: []
created_date: '2026-12-23T01:44:08Z'
updated_date: '2026-12-26T20:57:57Z'
field_updated_at:
  status: '2026-12-26T20:57:57.409Z'
  content: '2026-12-26T20:57:57.409Z'
labels:
  - phase-0
dependencies:
  - BB-1.4
parent_task_id: BB-1
type: feature
ordinal: 21000
workflow_history:
  - at: '2026-12-23T01:44:08Z'
    status: Backlog
  - at: '2026-12-23T21:35:48Z'
    from: Backlog
    status: Shaping
  - at: '2026-12-23T22:13:15Z'
    from: Shaping
    status: Tests Ready
  - at: '2026-12-23T22:30:49Z'
    from: Tests Ready
    status: In Progress
    checked: {ac: [1]}
  - at: '2026-12-23T22:43:23Z'
    checked: {ac: [2, 3]}
  - at: '2026-12-23T22:43:27Z'
    from: In Progress
    status: Verification
  - at: '2026-12-23T22:49:32Z'
    from: Verification
    status: Shaping
  - at: '2026-12-23T23:54:20Z'
    from: Shaping
    status: In Progress
    unchecked: {ac: [2]}
  - at: '2026-12-24T00:01:54Z'
    from: In Progress
    status: Verification
    checked: {ac: [1, 3]}
  - at: '2026-12-26T20:57:57Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Malea RH Suite doit pouvoir installer des paquets réels. Capacité CL-01 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Publication sur pnpr et installation dans un projet consommateur
- [x] #2 Aucun repli vers npmjs pour les paquets du scope
- [x] #3 Un seul paquet principal publié avec le cœur, ses points d'entrée et ses dépendances ; témoins privés
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-23 : page d'architecture « Les paquets » (apps/docs, architecture/plugin-packages) rédigée, à valider par Mahmoud avant tests et code. Elle couvre aussi BB-1.5 AC2 (contrats importables sans les handlers).

2026-12-23 : page « Les paquets » validée par Mahmoud (repositories rangés sous src/repository/).

2026-12-23 : page « Les paquets » validée par Mahmoud (repositories rangés sous src/repository/).

2026-12-23 : codé. Cœur dans packages/core, paquet principal en réexportations, témoins notes et digest en paquets, frontières gardées par exports, TypeScript et Biome, installation essayée depuis des archives (packages/installation). Restent AC2 (publication sur pnpr) et AC3 (non-repli), qui demandent l'accord de Mahmoud pour publier.

2026-12-23 : les quatre paquets publiés en 0.0.0 sur pnpr ; installés depuis pnpr dans un projet vide (mêmes réponses, une copie du cœur). AC3 : sur une copie jetable du routage (identique au serveur, registries import --check) avec un npmjs injoignable, un nom @2nm-studio absent répond 404, un autre nom 503.

2026-12-23 : Mahmoud demande le cœur dans le paquet principal (@2nm-studio/better-billing/core). Page « Les paquets » récrite en proposition, à valider avant tout code.

2026-12-24 : page validée par Mahmoud et codée. Cœur et plugins officiels dans le paquet principal (0.0.1), prestataires en paquets à part, packages/core supprimé. AC2 à refaire avec 0.0.1, publication à autoriser.

2026-12-24 : 0.0.1 publié sur pnpr et installé dans un projet vide avec les témoins (mêmes réponses, une seule copie du paquet). Les paquets 0.0.0 restent sur le registre local.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
