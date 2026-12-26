---
id: BB-1.18
title: EV-02.3 — Consumers
status: Done
assignee: []
created_date: '2026-12-23T01:44:08Z'
updated_date: '2026-12-26T20:57:57Z'
field_updated_at:
  status: '2026-12-26T20:57:57.155Z'
  content: '2026-12-26T20:57:57.155Z'
labels:
  - phase-0
dependencies:
  - BB-1.17
parent_task_id: BB-1
type: feature
ordinal: 19000
workflow_history:
  - at: '2026-12-23T01:44:08Z'
    status: Backlog
  - at: '2026-12-23T06:38:19Z'
    from: Backlog
    status: Shaping
  - at: '2026-12-23T07:40:47Z'
    from: Shaping
    status: Verification
    checked: {ac: [2, 3, 4, 5, 6]}
  - at: '2026-12-26T20:57:57Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
La livraison des faits est dans le cœur : les plugins et l'hôte en dépendent pour enchaîner les opérations. Capacité EV-02.3 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Un plugin ou l'hôte consomme un événement validé, sans plugin à installer
- [x] #2 Un curseur par plugin ; un échec est mis de côté, et les événements du même sujet attendent derrière lui
- [x] #3 Un échec est réessayé sans perdre ni sauter l'événement ; un rejeu n'écrit ni ne publie deux fois
- [x] #4 Écouter ne compte pas dans les cycles de dépendance
- [x] #5 Un événement publié par un écouteur garde sa cause (causationid)
- [x] #6 Page de conception validée par Mahmoud
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Codé le 23/12 (src/events/process.ts), tests tests/processing.test.ts avec Drizzle et Prisma sur PostgreSQL, parcours dans le playground. L'ordre se déclare par le sujet (plus de réglage ordered). AC 1 ouvert : l'application écoute en écrivant son propre plugin, createBilling n'a pas de 'on'.

Attentes entre essais (demande du 23/12) : 10 s, 1, 5, 10, 15, 20, 30, 45 min, puis toutes les 30 min ; réglables par advanced.events.retryDelays (secondes, la dernière se répète).

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
